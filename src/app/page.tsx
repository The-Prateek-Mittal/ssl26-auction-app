"use client";

import { useEffect, useState } from "react";
import io from "socket.io-client";
import { motion, AnimatePresence } from "framer-motion";
import { Trophy, Users, Zap, User, ArrowRight, ArrowLeft, Gavel, Play, RotateCcw, AlertOctagon, Edit3 } from "lucide-react";
import type { FullState, Team, Player } from "../types";

let socket: any;

export default function CombinedAuctionView() {
  const [state, setState] = useState<FullState | null>(null);
  const [allPlayers, setAllPlayers] = useState<Player[]>([]);
  const [customBidStep, setCustomBidStep] = useState(0.5);
  // Store the exact target custom bids per team
  const [customBids, setCustomBids] = useState<Record<number, string>>({});

  useEffect(() => {
    const socketUrl = typeof window !== 'undefined' ? window.location.origin : '';
    socket = io(socketUrl, {
      transports: ['polling', 'websocket'],
      withCredentials: false,
    });

    socket.on("sync_state", (data: FullState) => {
      setState(data);
      fetch("/api/players")
        .then((res) => res.json())
        .then((data) => setAllPlayers(data))
        .catch(err => console.error(err));
    });

    socket.on("timer_update", (data: { timer: number; status: string }) => {
      setState((prev) =>
        prev
          ? {
              ...prev,
              auctionState: {
                ...prev.auctionState,
                timer: Math.max(0, data.timer),
                status: data.status as any,
              },
            }
          : null
      );
    });

    socket.on("error_msg", (msg: string) => {
      alert(msg);
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  const nextPlayer = () => socket.emit("admin_next_player");
  const prevPlayer = () => socket.emit("admin_prev_player");
  const markSold = () => socket.emit("admin_mark_sold_manual");
  
  // Resets
  const resetPlayer = () => {
     if (confirm("Undo sale and reset this specific player? This will refund their team.")) {
        socket.emit("admin_reset_player");
     }
  };
  const resetAuction = () => {
     if (confirm("WARNING: Are you sure you want to completely FACTORY RESET the entire auction? All budgets and sales will be wiped!")) {
        socket.emit("admin_reset_auction");
     }
  };
  
  const placeBid = (teamId: number, amount: number) => {
    socket.emit("admin_place_bid", { teamId, amount });
    // Reset the specific input box for that team safely
    setCustomBids(prev => ({...prev, [teamId]: ''}));
  };

  if (!state)
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-900 text-white">
        <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-blue-500"></div>
      </div>
    );

  const { teams, auctionState, activePlayer } = state;
  const leadingTeam = teams.find((t) => t.id === auctionState.leadingTeamId);

  // Status Colors
  const statusColors: Record<string, string> = {
    waiting: "text-gray-400",
    active: "text-green-400",
    going_once: "text-yellow-400",
    going_twice: "text-orange-400",
    sold: "text-red-500",
  };

  const statusGlow: Record<string, string> = {
    waiting: "shadow-none",
    active: "shadow-[0_0_15px_rgba(74,222,128,0.5)]",
    going_once: "shadow-[0_0_15px_rgba(250,204,21,0.5)]",
    going_twice: "shadow-[0_0_15px_rgba(251,146,60,0.5)]",
    sold: "shadow-[0_0_15px_rgba(239,68,68,0.5)]",
  };

  return (
    <div className="min-h-screen bg-[#0f172a] text-white overflow-hidden bg-grid-white relative font-sans flex flex-col">
      <div className="absolute inset-0 bg-gradient-to-br from-blue-900/20 via-[#0f172a] to-purple-900/20 z-0 pointer-events-none"></div>
      
      <header className="relative z-10 p-4 flex justify-between items-center crystal border-b border-white/10 shrink-0">
        <div className="flex items-center gap-3">
          <Trophy className="w-8 h-8 text-yellow-500" />
          <h1 className="text-3xl font-heading font-black tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-400">
            SSL 2026 AUCTION
          </h1>
        </div>
        
        {/* CEO Control Bar (Top Right) */}
        <div className="flex items-center gap-4 bg-black/40 px-6 py-2 rounded-full border border-white/10">
          
          <button onClick={resetAuction} className="flex items-center gap-1 px-3 py-1 bg-red-500/20 hover:bg-red-500/40 text-red-400 rounded-full transition text-xs font-bold tracking-wider">
             <AlertOctagon className="w-3 h-3"/> FACTORY RESET
          </button>
          
          <div className="w-px h-6 bg-white/20 mx-2"></div>
          
          <button onClick={prevPlayer} className="p-2 hover:bg-white/10 rounded-full transition"><ArrowLeft className="w-5 h-5 text-gray-300" /></button>
          <span className="font-semibold text-gray-300 uppercase tracking-widest text-sm">Navigation</span>
          <button onClick={nextPlayer} className="p-2 hover:bg-white/10 rounded-full transition"><ArrowRight className="w-5 h-5 text-gray-300" /></button>
          
          <div className="w-px h-6 bg-white/20 mx-2"></div>
          
          <span className="text-sm text-gray-400 uppercase tracking-widest">Global Bump:</span>
          <input 
            type="number" step="0.5" 
            value={customBidStep}
            onChange={(e) => setCustomBidStep(parseFloat(e.target.value))}
            className="w-16 bg-transparent border-b border-white/20 text-center font-bold text-blue-400 focus:outline-none"
          />
          <span className="text-sm text-gray-500">Cr</span>
        </div>
      </header>

      <main className="relative z-10 flex flex-grow overflow-hidden">
        
        {/* Left: Player Card & Timers */}
        <div className="flex-grow p-6 flex flex-col h-full overflow-y-auto custom-scrollbar">
          
          <div className="flex-grow flex flex-col justify-center items-center">
             <AnimatePresence mode="wait">
              {!activePlayer ? (
                <motion.div
                  key="waiting"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  className="text-center"
                >
                  <div className="w-32 h-32 mx-auto mb-6 rounded-full bg-blue-500/20 flex items-center justify-center animate-float cursor-pointer hover:bg-blue-500/30 transition" onClick={nextPlayer}>
                    <Trophy className="w-16 h-16 text-blue-400" />
                  </div>
                  <h2 className="text-4xl font-heading font-light text-gray-400 mb-4">
                    Ready for Auction
                  </h2>
                  <button onClick={nextPlayer} className="px-8 py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-full font-bold tracking-widest shadow-lg shadow-blue-500/30 transition-all">LOAD FIRST PLAYER</button>
                </motion.div>
              ) : (
                <motion.div
                  key={activePlayer.id}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 1.1 }}
                  transition={{ type: "spring", bounce: 0.4 }}
                  className="w-full max-w-4xl flex flex-col gap-6"
                >
                  <div className="glass rounded-3xl p-8 relative overflow-hidden">
                    <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-blue-500 to-purple-500"></div>

                    {/* Quick Undo Player Button */}
                    {auctionState.status !== 'waiting' && auctionState.currentBid > 1 && (
                      <button onClick={resetPlayer} className="absolute top-4 right-4 flex items-center gap-1 text-xs font-bold text-yellow-400 bg-yellow-400/10 hover:bg-yellow-400/20 px-3 py-1.5 rounded-full backdrop-blur-sm border border-yellow-400/20 transition">
                         <RotateCcw className="w-3 h-3" /> UNDO PLAYER BIDS/SALE
                      </button>
                    )}

                    <div className="flex flex-col md:flex-row items-center md:items-start gap-8 mt-2">
                       {/* Profile Circle */}
                      <div className="flex-shrink-0 w-40 h-40 rounded-full bg-gradient-to-tr from-gray-800 to-gray-700 border-4 border-gray-600 flex items-center justify-center overflow-hidden shadow-2xl shrink-0">
                        <User className="w-20 h-20 text-gray-400" />
                      </div>
                      
                      <div className="flex-grow text-center md:text-left min-w-0">
                        <h2 className="text-5xl font-heading font-bold mb-3 truncate">
                          {activePlayer.name}
                        </h2>

                        <div className="flex flex-wrap gap-2 mb-4 justify-center md:justify-start">
                          {activePlayer.sports.split(",").map((s: string, i: number) => (
                            <span
                              key={i}
                              className="px-3 py-1 rounded-full bg-white/10 text-blue-300 font-medium text-sm border border-white/5"
                            >
                              {s.trim()}
                            </span>
                          ))}
                        </div>

                        {/* Note & Position Info */}
                        <div className="bg-white/5 p-4 rounded-xl border border-white/5 mb-6 shadow-inner">
                           <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              <div>
                                 <p className="text-gray-400 uppercase tracking-widest text-[10px] mb-1 font-bold">Position / Specialty</p>
                                 <p className="text-sm text-gray-200 leading-relaxed font-medium">
                                   {activePlayer.position || "N/A"}
                                 </p>
                              </div>
                              <div>
                                 <p className="text-gray-400 uppercase tracking-widest text-[10px] mb-1 font-bold">Special Note</p>
                                 <p className="text-sm text-gray-200 leading-relaxed italic max-h-[80px] overflow-y-auto">
                                   {activePlayer.special_note || "N/A"}
                                 </p>
                              </div>
                           </div>
                        </div>

                        {/* Base Price */}
                        <div className="inline-block px-5 py-2 bg-gradient-to-r from-blue-900/50 to-transparent border-l-4 border-blue-500 rounded-r-lg">
                            <p className="text-blue-300 uppercase tracking-widest text-xs mb-1 font-bold">Base Price</p>
                            <p className="text-3xl font-black text-white">
                              {activePlayer.base_price} <span className="text-xl text-blue-400 font-medium">Cr</span>
                            </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Bidding State Box */}
                  <div className="flex gap-4">
                    <motion.div
                      key={auctionState.currentBid}
                      initial={{ y: 20, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      className={`flex-grow crystal rounded-2xl p-6 flex justify-between items-center transition-all duration-300 border border-white/10 ${
                        statusGlow[auctionState.status] || ""
                      }`}
                    >
                      <div>
                        <p className="uppercase tracking-widest text-gray-400 mb-1 font-semibold text-sm">
                          Current Bid
                        </p>
                        <div className="flex items-baseline gap-2">
                          <span className="text-6xl font-heading font-black text-white">
                            {auctionState.currentBid}
                          </span>
                          <span className="text-2xl font-medium text-gray-400">
                            Cr
                          </span>
                        </div>
                      </div>

                      <div className="text-right">
                        <p className="uppercase tracking-widest text-gray-400 mb-1 font-semibold text-sm">
                          Leading Team
                        </p>
                        {leadingTeam ? (
                          <div className="text-3xl font-heading font-bold text-blue-400 max-w-[200px] break-words line-clamp-2 leading-tight">
                            {leadingTeam.name}
                          </div>
                        ) : (
                          <div className="text-xl font-medium text-gray-500 italic">
                            No bids yet
                          </div>
                        )}
                      </div>
                    </motion.div>

                    {/* Large Timer Block */}
                    <div className="w-56 crystal rounded-2xl p-4 flex flex-col items-center justify-center border border-white/10 relative overflow-hidden">
                      <p className="uppercase tracking-widest text-gray-400 mb-1 z-10 font-semibold text-xs">
                        Time Remaining
                      </p>
                      <div
                        className={`text-6xl font-mono font-black z-10 ${
                          statusColors[auctionState.status] || ""
                        }`}
                      >
                        {auctionState.timer}
                      </div>
                      <p
                        className={`mt-1 uppercase tracking-widest font-bold z-10 text-sm ${
                          statusColors[auctionState.status] || ""
                        }`}
                      >
                        {auctionState.status.replace("_", " ")}
                      </p>
                      
                      {auctionState.timer === 0 && (
                        <div className="absolute inset-0 bg-black/50 z-20 flex flex-col items-center justify-center gap-2 backdrop-blur-sm">
                           {leadingTeam && <button onClick={markSold} className="px-4 py-2 bg-red-500 hover:bg-red-600 rounded text-sm font-bold shadow-lg flex items-center gap-2 transition hover:scale-105"><Gavel className="w-4 h-4"/> Force Sold</button>}
                        </div>
                      )}

                      <div className="absolute bottom-0 left-0 h-1 bg-white/20 w-full">
                        <motion.div
                          className={`h-full ${
                            auctionState.timer > 3
                              ? "bg-green-500"
                              : auctionState.timer > 1
                              ? "bg-yellow-500"
                              : "bg-red-500"
                          }`}
                          initial={{ width: "100%" }}
                          animate={{
                            width: `${(auctionState.timer / 5) * 100}%`,
                          }}
                          transition={{ duration: 1, ease: "linear" }}
                        />
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          
          {/* Bottom Control Bar for Teams (The "Clicker" for CEO) */}
          {activePlayer && (
             <div className="mt-8 grid grid-cols-2 md:grid-cols-4 gap-4 pb-2 shrink-0">
               {teams.map((t) => (
                 <div
                   key={t.id}
                   className={`flex flex-col crystal p-4 rounded-2xl border-2 transition-all duration-300 relative ${
                     leadingTeam?.id === t.id 
                     ? "bg-blue-600/30 border-blue-400 shadow-[0_0_20px_rgba(59,130,246,0.5)]"
                     : auctionState.status === 'sold'
                     ? "bg-gray-800/20 border-gray-700 opacity-50"
                     : "bg-[#1e293b]/70 border-white/10 hover:border-gray-500"
                   }`}
                 >
                    <div className="text-center mb-3">
                       <span className="font-heading font-black text-xl mb-1 text-center w-full truncate block px-2 leading-tight">{t.name}</span>
                       <span className="text-gray-400 text-xs font-semibold">{t.budget.toFixed(2)} Cr left</span>
                    </div>
                    
                    {/* The One-Click Bump Button */}
                    <button 
                       disabled={auctionState.status === 'sold' || t.budget < auctionState.currentBid + customBidStep}
                       onClick={() => placeBid(t.id, auctionState.currentBid + customBidStep)}
                       className={`w-full py-3 rounded-xl font-black text-lg tracking-wider transition-all transform hover:scale-[1.02] active:scale-[0.98] shadow-lg mb-3 ${
                          leadingTeam?.id === t.id ? "bg-blue-500/50 text-white cursor-not-allowed border border-blue-400/50" : 
                          auctionState.status === 'sold' || t.budget < auctionState.currentBid + customBidStep ? "bg-white/5 text-gray-500 cursor-not-allowed" :
                          "bg-white/10 text-white hover:bg-white/25 border border-white/20"
                       }`}
                    >
                       + {customBidStep} Cr
                    </button>
                    
                    {/* Direct Exact Input Box Area */}
                    <div className="mt-auto border-t border-white/10 pt-3">
                       <div className="flex bg-black/40 rounded-lg overflow-hidden border border-white/5 disabled-opacity-50">
                         <div className="px-2 py-1.5 flex items-center justify-center bg-white/5 border-r border-white/10">
                           <Edit3 className="w-3 h-3 text-gray-400" />
                         </div>
                         <input 
                           type="number" 
                           placeholder="Set exactly..."
                           disabled={auctionState.status === 'sold'}
                           value={customBids[t.id] || ''}
                           onChange={(e) => setCustomBids(prev => ({...prev, [t.id]: e.target.value}))}
                           className="flex-grow bg-transparent px-2 text-sm font-bold text-center focus:outline-none min-w-0"
                         />
                         <button 
                           disabled={auctionState.status === 'sold'}
                           onClick={() => placeBid(t.id, parseFloat(customBids[t.id]) || auctionState.currentBid)}
                           className="px-3 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs"
                         >
                           SET
                         </button>
                       </div>
                    </div>
                 </div>
               ))}
             </div>
          )}
          
          {/* Team Rosters Section */}
          <div className="mt-8 crystal p-6 rounded-3xl border border-white/10 shrink-0 mb-8">
             <h3 className="text-xl font-heading font-black mb-6 flex items-center gap-2">
               <Users className="w-6 h-6 text-blue-500"/> Team Rosters
             </h3>
             <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
               {teams.map(t => {
                  const teamPlayers = allPlayers.filter(p => p.team_id === t.id && p.status === 'sold');
                  return (
                    <div key={t.id} className="bg-white/5 rounded-2xl p-4 border border-white/5 flex flex-col h-64">
                      <h4 className="font-bold text-lg mb-3 truncate text-blue-400 shrink-0 border-b border-white/10 pb-2">{t.name}</h4>
                      <div className="space-y-2 overflow-y-auto custom-scrollbar pr-2 flex-grow">
                        {teamPlayers.length === 0 && <p className="text-sm text-gray-500 italic">No players yet</p>}
                        {teamPlayers.map(p => (
                          <div key={p.id} className="flex justify-between items-center text-sm bg-black/20 p-2 rounded gap-2 hover:bg-white/5 transition">
                            <span className="font-medium truncate" title={p.name}>{p.name}</span>
                            <span className="text-green-400 font-bold shrink-0">{p.sold_price} Cr</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )
               })}
             </div>
          </div>
        </div>

        {/* Right: Compact Sidebar for Stats */}
        <div className="w-[320px] bg-[#0b1120] border-l border-white/5 p-6 flex flex-col shrink-0">
          <h3 className="text-lg font-heading uppercase tracking-widest font-semibold text-gray-400 mb-6 flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-500" /> Teams
          </h3>

          <div className="flex flex-col gap-4">
            {[...teams]
              .sort((a, b) => b.budget - a.budget)
              .map((team) => (
                <div
                  key={team.id}
                  className={`p-4 rounded-xl relative overflow-hidden transition-all duration-300 ${
                    leadingTeam?.id === team.id
                      ? "bg-blue-600/20 border border-blue-500/50 transform scale-105 z-10"
                      : "bg-white/5 border border-white/10"
                  }`}
                >
                  <div className="flex justify-between items-start mb-2 relative z-10">
                    <h4 className="font-heading font-bold text-base text-white truncate max-w-[150px]">
                      {team.name}
                    </h4>
                    <div className="text-right shrink-0">
                      <span className="text-xl font-black text-green-400">
                        {team.budget.toFixed(1)}
                      </span>
                    </div>
                  </div>

                  <div className="flex justify-between items-center text-xs text-gray-400 relative z-10">
                    <span>{team.players_count} / 30 Players</span>

                    <div className="flex gap-1">
                      <Zap className={`w-3 h-3 ${team.powerup_double_used ? "text-gray-700" : "text-purple-400"}`} />
                      <Zap className={`w-3 h-3 ${team.powerup_block_used ? "text-gray-700" : "text-blue-400"}`} />
                      <Zap className={`w-3 h-3 ${team.powerup_steal_used ? "text-gray-700" : "text-orange-400"}`} />
                    </div>
                  </div>

                  <div className="w-full h-1 bg-gray-800 rounded-full mt-3 overflow-hidden relative z-10">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        team.budget < 20 ? "bg-red-500" : team.budget < 50 ? "bg-yellow-500" : "bg-green-500"
                      }`}
                      style={{ width: `${Math.max(0, Math.min(100, (team.budget / 150) * 100))}%` }}
                    ></div>
                  </div>
                  
                  {leadingTeam?.id === team.id && (
                    <div className="absolute inset-0 bg-blue-500/10 animate-pulse pointer-events-none"></div>
                  )}
                </div>
              ))}
          </div>
        </div>
      </main>
    </div>
  );
}
