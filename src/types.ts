export interface Team {
  id: number;
  name: string;
  budget: number;
  players_count: number;
  powerup_double_used: boolean;
  powerup_block_used: boolean;
  powerup_steal_used: boolean;
}

export interface Player {
  id: number;
  name: string;
  sports: string;
  contact: string;
  base_price: number;
  position: string;
  special_note: string;
  status: 'unsold' | 'sold';
  team_id: number | null;
  sold_price: number;
  team_name?: string;
}

export interface AuctionState {
  activePlayerId: number | null;
  currentBid: number;
  leadingTeamId: number | null;
  timer: number;
  status: 'waiting' | 'active' | 'going_once' | 'going_twice' | 'sold';
  timerInterval: any;
}

export interface FullState {
  teams: Team[];
  auctionState: AuctionState;
  activePlayer: Player | null;
}
