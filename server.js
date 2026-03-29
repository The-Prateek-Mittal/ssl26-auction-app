const express = require('express');
const next = require('next');
const http = require('http');
const { Server } = require('socket.io');
const Database = require('better-sqlite3');
const xlsx = require('xlsx');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const dev = process.env.NODE_ENV !== 'production';
const app = next({ dev });
const handle = app.getRequestHandler();

const PORT = process.env.PORT || 3000;

// Initialize Database
function initDb() {
  const db = new Database(path.join(__dirname, 'database.sqlite'));
  
  // Enable WAL mode for better performance
  db.pragma('journal_mode = WAL');

  db.exec(`
    CREATE TABLE IF NOT EXISTS teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE,
      budget REAL DEFAULT 150,
      players_count INTEGER DEFAULT 0,
      powerup_double_used BOOLEAN DEFAULT 0,
      powerup_block_used BOOLEAN DEFAULT 0,
      powerup_steal_used BOOLEAN DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT,
      sports TEXT,
      contact TEXT,
      base_price REAL DEFAULT 1,
      position TEXT,
      special_note TEXT,
      status TEXT DEFAULT 'unsold',
      team_id INTEGER DEFAULT NULL,
      sold_price REAL DEFAULT 0,
      FOREIGN KEY(team_id) REFERENCES teams(id)
    );
  `);

  // Seed default teams
  const teams = ['VC Vikings', 'Deadly Deans', 'Academic Avengers', 'Marketing Muketers'];
  const insertTeam = db.prepare('INSERT OR IGNORE INTO teams (name, budget) VALUES (?, 150)');
  for (const team of teams) {
    insertTeam.run(team);
  }
  
  // Auto-Load Players from Excel if DB is empty
  const playersCount = db.prepare('SELECT COUNT(*) as count FROM players').get();
  if (playersCount.count === 0) {
     const filePath = path.join(__dirname, 'data', 'PlayersForm_SSL26 (Responses).xlsx');
     const legacyPath = path.join(__dirname, '..', 'PlayersForm_SSL26 (Responses).xlsx');
     const finalPath = fs.existsSync(filePath) ? filePath : legacyPath;
     if (fs.existsSync(finalPath)) {
        console.log("Auto-seeding players from Excel...");
        const workbook = xlsx.readFile(finalPath);
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const data = xlsx.utils.sheet_to_json(sheet);
        
        const insertStmt = db.prepare('INSERT INTO players (name, sports, contact, base_price, status, position, special_note) VALUES (?, ?, ?, ?, ?, ?, ?)');
        const insertMany = db.transaction((rows) => {
          for (const row of rows) {
            const name = row['Name'] || 'Unknown';
            const sports = row['Sports you play ?'] || 'Unknown';
            const contact = row['Contact No. (WhatsApp Preferably) : '] ? String(row['Contact No. (WhatsApp Preferably) : ']) : 'Unknown';
            const position = row['Any position you prefer for particular sport? (Write your response like (Sports Name, Position)'] || '';
            const special_note = row['Anything else you want to provide to owners so they can select you in their team ? (Optional)'] || '';
            insertStmt.run(name, sports, contact, 1.0, 'unsold', position, special_note);
          }
        });
        insertMany(data);
        console.log(`Successfully loaded ${data.length} players.`);
     }
  }

  return db;
}

// Global Auction State
let auctionState = {
  activePlayerId: null,
  currentBid: 0,
  leadingTeamId: null,
  timer: 0,
  status: 'waiting', // waiting, active, going_once, going_twice, sold
  timerInterval: null
};

// Function to export sold results to Excel (Updated for Team tabs)
function exportResultsToExcel(db, io) {
  try {
     const wb = xlsx.utils.book_new();
     
     // Get all teams
     const teams = db.prepare('SELECT * FROM teams').all();
     
     for (const team of teams) {
         const teamPlayers = db.prepare('SELECT name as "Player Name", sports as "Sports", sold_price as "Bought Price (Cr)", position as "Position" FROM players WHERE team_id = ? AND status = "sold"').all(team.id);
         
         // Create the sheet data with the players
         const sheetData = [...teamPlayers];
         
         // Add blank space and final totals
         sheetData.push({}); // empty row
         sheetData.push({
             "Player Name": 'TOTAL SPENT',
             "Sports": '',
             "Bought Price (Cr)": (150 - team.budget).toFixed(2)
         });
         sheetData.push({
             "Player Name": 'LEFT BUDGET',
             "Sports": '',
             "Bought Price (Cr)": team.budget.toFixed(2)
         });
         
         const wsTeam = xlsx.utils.json_to_sheet(sheetData);
         // Name sheets properly (shortened if too long)
         const safeTeamName = team.name.substring(0, 31);
         xlsx.utils.book_append_sheet(wb, wsTeam, safeTeamName);
     }
     
     const unsoldPlayers = db.prepare('SELECT name as "Player Name", sports as "Sports", position as "Position" FROM players WHERE status = "unsold"').all();
     if (unsoldPlayers.length > 0) {
       const wsUnsold = xlsx.utils.json_to_sheet(unsoldPlayers);
       xlsx.utils.book_append_sheet(wb, wsUnsold, 'Unsold Players');
     }
     
     const dataDir = path.join(__dirname, 'data');
     if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
     const resultPath = path.join(dataDir, 'SSL26_Auction_Results.xlsx');
     xlsx.writeFile(wb, resultPath);
     console.log('Auction results exported to SSL26_Auction_Results.xlsx');
  } catch (error) {
     console.error('FAILED to export Excel (File might be open):', error.message);
     if (io) {
        io.emit('error_msg', 'Cannot update Excel sheet. Please make sure the Excel file is CLOSED on your computer so the system can overwrite it!');
     }
  }
}

app.prepare().then(() => {
  const db = initDb();
  
  const server = express();
  server.use(cors());
  server.use(express.json());

  const httpServer = http.createServer(server);
  const io = new Server(httpServer, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
    transports: ['polling', 'websocket'],
    allowEIO3: true,
    pingTimeout: 60000,
    pingInterval: 25000
  });

  server.get('/api/teams', (req, res) => {
    const teams = db.prepare('SELECT * FROM teams').all();
    res.json(teams);
  });

  server.get('/api/players', (req, res) => {
    const players = db.prepare('SELECT players.*, teams.name as team_name FROM players LEFT JOIN teams ON players.team_id = teams.id').all();
    res.json(players);
  });
  
  // Real-time Socket Event Handlers
  io.on('connection', (socket) => {
    
    const broadcastState = () => {
      const teams = db.prepare('SELECT * FROM teams').all();
      let activePlayer = null;
      if (auctionState.activePlayerId) {
        activePlayer = db.prepare('SELECT * FROM players WHERE id = ?').get(auctionState.activePlayerId);
      }
      io.emit('sync_state', {
        teams,
        auctionState: { ...auctionState, timerInterval: null }, // strip interval from payload
        activePlayer
      });
    };

    // Initial broadcast
    broadcastState();

    const setPlayerActive = (playerId) => {
      if (auctionState.timerInterval) clearInterval(auctionState.timerInterval);
      
      const player = db.prepare('SELECT * FROM players WHERE id = ?').get(playerId);
      if (player) {
         auctionState.activePlayerId = playerId;
         
         if (player.status === 'sold') {
            // Load their sold state!
            auctionState.currentBid = player.sold_price;
            auctionState.leadingTeamId = player.team_id;
            auctionState.status = 'sold';
            auctionState.timer = 0;
         } else {
            // Load base state
            auctionState.currentBid = player.base_price;
            auctionState.leadingTeamId = null;
            auctionState.status = 'active';
            auctionState.timer = 0;
         }
         
         broadcastState();
      }
    };
    
    // Abstracted timer logic to reuse
    const triggerTimer = () => {
       if (auctionState.timerInterval) clearInterval(auctionState.timerInterval);
       auctionState.timer = 5;
       auctionState.status = 'active';
       
       auctionState.timerInterval = setInterval(() => {
          if (auctionState.timer > 0) {
              auctionState.timer -= 1;
              if (auctionState.timer === 3) auctionState.status = 'going_once';
              if (auctionState.timer === 1) auctionState.status = 'going_twice';
              
              if (auctionState.timer === 0) {
                 clearInterval(auctionState.timerInterval);
                 auctionState.status = 'sold';
                 // Auto-sell logic if bid exists
                 if (auctionState.leadingTeamId) {
                     db.prepare('UPDATE players SET status = ?, team_id = ?, sold_price = ? WHERE id = ?').run('sold', auctionState.leadingTeamId, auctionState.currentBid, auctionState.activePlayerId);
                     db.prepare('UPDATE teams SET budget = budget - ?, players_count = players_count + 1 WHERE id = ?').run(auctionState.currentBid, auctionState.leadingTeamId);
                     exportResultsToExcel(db, io);
                     broadcastState();
                 } else {
                     db.prepare('UPDATE players SET status = ? WHERE id = ?').run('unsold', auctionState.activePlayerId);
                     broadcastState();
                 }
              }
              io.emit('timer_update', { timer: auctionState.timer, status: auctionState.status });
          }
       }, 1000);
       broadcastState();
    };

    socket.on('admin_set_player', (playerId) => {
      setPlayerActive(playerId);
    });

    socket.on('admin_next_player', () => {
       const currentPlayerId = auctionState.activePlayerId || 0;
       let nextPlayer = db.prepare('SELECT id FROM players WHERE id > ? AND status = "unsold" ORDER BY id ASC LIMIT 1').get(currentPlayerId);
       
       if (!nextPlayer) {
          nextPlayer = db.prepare('SELECT id FROM players WHERE id > ? ORDER BY id ASC LIMIT 1').get(currentPlayerId);
       }
       if (!nextPlayer) {
          nextPlayer = db.prepare('SELECT id FROM players ORDER BY id ASC LIMIT 1').get();
       }
       
       if (nextPlayer) {
           setPlayerActive(nextPlayer.id);
       }
    });

    socket.on('admin_prev_player', () => {
       const currentPlayerId = auctionState.activePlayerId || 999999;
       let prevPlayer = db.prepare('SELECT id FROM players WHERE id < ? AND status = "unsold" ORDER BY id DESC LIMIT 1').get(currentPlayerId);
       
       if (!prevPlayer) {
          prevPlayer = db.prepare('SELECT id FROM players WHERE id < ? ORDER BY id DESC LIMIT 1').get(currentPlayerId);
       }
       if (!prevPlayer) {
          prevPlayer = db.prepare('SELECT id FROM players ORDER BY id DESC LIMIT 1').get();
       }
       if (prevPlayer) {
           setPlayerActive(prevPlayer.id);
       }
    });

    socket.on('admin_start_timer', () => {
       triggerTimer();
    });

    socket.on('admin_place_bid', (data) => {
       // data = { teamId, amount }
       const team = db.prepare('SELECT budget FROM teams WHERE id = ?').get(data.teamId);
       if (!team) return;
       if (data.amount > team.budget) {
           socket.emit('error_msg', 'Budget exceeded!');
           return;
       }
       // Removed the 'must be higher' limitation as requested by the user
       
       auctionState.currentBid = data.amount;
       auctionState.leadingTeamId = data.teamId;
       
       // Call triggerTimer to start/restart the 5s countdown automatically
       triggerTimer();
    });
    
    socket.on('admin_mark_sold_manual', () => {
         if (auctionState.activePlayerId && auctionState.leadingTeamId) {
             if (auctionState.timerInterval) clearInterval(auctionState.timerInterval);
             auctionState.status = 'sold';
             
             db.prepare('UPDATE players SET status = ?, team_id = ?, sold_price = ? WHERE id = ?').run('sold', auctionState.leadingTeamId, auctionState.currentBid, auctionState.activePlayerId);
             db.prepare('UPDATE teams SET budget = budget - ?, players_count = players_count + 1 WHERE id = ?').run(auctionState.currentBid, auctionState.leadingTeamId);
             
             exportResultsToExcel(db, io);
             broadcastState();
         }
    });

    socket.on('admin_mark_unsold', () => {
       if (auctionState.activePlayerId) {
          db.prepare('UPDATE players SET status = ? WHERE id = ?').run('unsold', auctionState.activePlayerId);
          auctionState.activePlayerId = null;
          auctionState.status = 'waiting';
          if (auctionState.timerInterval) clearInterval(auctionState.timerInterval);
          broadcastState();
       }
    });

    // --- Reset Current Player ---
    socket.on('admin_reset_player', () => {
       if (auctionState.activePlayerId) {
           const p = db.prepare('SELECT status, sold_price, team_id FROM players WHERE id = ?').get(auctionState.activePlayerId);
           if (p && p.status === 'sold' && p.team_id) {
               // refund team
               db.prepare('UPDATE teams SET budget = budget + ?, players_count = players_count - 1 WHERE id = ?').run(p.sold_price, p.team_id);
               // Unsell player
               db.prepare('UPDATE players SET status = "unsold", team_id = NULL, sold_price = 0 WHERE id = ?').run(auctionState.activePlayerId);
           } else if (p) {
               db.prepare('UPDATE players SET status = "unsold" WHERE id = ?').run(auctionState.activePlayerId);
           }
           auctionState.status = 'active';
           auctionState.leadingTeamId = null;
           // reset to base price
           const playerBaseParams = db.prepare('SELECT base_price FROM players WHERE id=?').get(auctionState.activePlayerId);
           auctionState.currentBid = playerBaseParams ? playerBaseParams.base_price : 1.0; 
           
           if (auctionState.timerInterval) clearInterval(auctionState.timerInterval);
           auctionState.timer = 0;
           
           exportResultsToExcel(db, io);
           broadcastState();
       }
    });

    // --- Factory Reset App ---
    socket.on('admin_reset_auction', () => {
        // Reset all teams back to 150
        db.prepare('UPDATE teams SET budget = 150, players_count = 0').run();
        // Unsell all players
        db.prepare('UPDATE players SET status = "unsold", team_id = NULL, sold_price = 0').run();
        
        // Wipe local auction state
        auctionState.activePlayerId = null;
        auctionState.currentBid = 0;
        auctionState.leadingTeamId = null;
        auctionState.status = 'waiting';
        auctionState.timer = 0;
        if (auctionState.timerInterval) clearInterval(auctionState.timerInterval);
        
        // Re-export (which will show 150 for all teams and no sold players)
        exportResultsToExcel(db, io);
        
        broadcastState();
    });

  });

  // Next.js handler for all other routes
  server.use((req, res) => {
    return handle(req, res);
  });

  httpServer.listen(PORT, (err) => {
    if (err) throw err;
    console.log(`> Ready on http://localhost:${PORT}`);
  });
});
