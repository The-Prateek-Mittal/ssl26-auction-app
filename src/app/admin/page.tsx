"use client";

import { useEffect, useState } from "react";
import io from "socket.io-client";
import { Play, Gavel, UserPlus, RefreshCw, Upload, Users } from "lucide-react";
import type { FullState, Player } from "../../types";

let socket: any;

export default function AdminView() {
  const [state, setState] = useState<FullState | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(false);
  const [customBidStep, setCustomBidStep] = useState(0.5);

  const fetchPlayers = async () => {
    const res = await fetch("/api/players");
    const data = await res.json();
    setPlayers(data);
  };

  useEffect(() => {
    const socketUrl = typeof window !== 'undefined' ? window.location.origin : '';
    socket = io(socketUrl, {
      transports: ['polling', 'websocket'],
      withCredentials: false,
    });

    socket.on("sync_state", (data: FullState) => {
      setState(data);
      if (data.auctionState.status === "waiting") fetchPlayers();
    });

    socket.on("timer_update", (data: { timer: number; status: string }) => {
      setState((prev) =>
        prev
          ? {
              ...prev,
              auctionState: {
                ...prev.auctionState,
                timer: data.timer,
                status: data.status as any,
              },
            }
          : null
      );
    });

    socket.on("error_msg", (msg: string) => {
      alert(msg);
    });

    fetchPlayers();

    return () => {
      socket.disconnect();
    };
  }, []);

  const handleSeedDB = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/seed-players", { method: "POST" });
      const data = await res.json();
      if (data.success) {
        alert(`Successfully seeded ${data.count} players!`);
        fetchPlayers();
      } else {
        alert("Failed to seed: " + data.error);
      }
    } catch (err) {
      console.error(err);
    }
    setLoading(false);
  };

  const setPlayer = (id: number) => {
    if (confirm("Set this player as active?"))
      socket.emit("admin_set_player", id);
  };

  const placeBid = (teamId: number, amount: number) => {
    socket.emit("admin_place_bid", { teamId, amount });
  };

  const startTimer = () => socket.emit("admin_start_timer");
  const markUnsold = () => {
    if (confirm("Mark current player as Unsold and end round?"))
      socket.emit("admin_mark_unsold");
  };

  if (!state) return <div className="p-10">Loading Admin Dashboard...</div>;

  const { teams, auctionState, activePlayer } = state;

  return (
    <div className="min-h-screen bg-gray-100 text-gray-900 p-8">
      <header className="flex justify-between items-center mb-8 pb-4 border-b border-gray-300">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-3">
            <Gavel className="text-blue-600" /> Auction Controller (Admin)
          </h1>
          <p className="text-gray-500">
            Manage real-time bidding, timers, and players.
          </p>
        </div>

        <div className="flex gap-4">
          <button
            onClick={handleSeedDB}
            disabled={loading}
            className="px-4 py-2 bg-yellow-600 hover:bg-yellow-700 text-white rounded-lg flex items-center gap-2 transition"
          >
            {loading ? (
              <RefreshCw className="w-5 h-5 animate-spin" />
            ) : (
              <Upload className="w-5 h-5" />
            )}
            Load Excel Data
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="col-span-2 space-y-8">
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200">
            <h2 className="text-sm font-semibold text-gray-400 uppercase tracking-widest mb-4">
              Current Action
            </h2>

            {activePlayer ? (
              <div>
                <div className="flex justify-between items-start mb-6">
                  <div>
                    <h3 className="text-4xl font-black">{activePlayer.name}</h3>
                    <p className="text-xl text-gray-500">
                      {activePlayer.sports}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm text-gray-400 uppercase">Base Price</p>
                    <p className="text-3xl font-bold">
                      {activePlayer.base_price} Cr
                    </p>
                  </div>
                </div>

                <hr className="mb-6" />

                <div className="flex gap-6 items-center">
                  <div className="p-4 bg-gray-50 rounded-xl flex-grow text-center border">
                    <p className="text-gray-500 uppercase tracking-wide text-sm font-bold">
                      Current Bid
                    </p>
                    <p className="text-5xl font-black text-blue-600">
                      {auctionState.currentBid} Cr
                    </p>
                  </div>
                  <div className="p-4 bg-gray-50 rounded-xl flex-grow text-center border">
                    <p className="text-gray-500 uppercase tracking-wide text-sm font-bold">
                      Leading Team
                    </p>
                    <p className="text-3xl font-bold text-gray-800 mt-2">
                      {teams.find((t) => t.id === auctionState.leadingTeamId)
                        ?.name || "None"}
                    </p>
                  </div>
                  <div className="p-4 bg-gray-900 rounded-xl flex-grow text-center text-white border">
                    <p className="text-gray-400 uppercase tracking-wide text-sm font-bold">
                      Timer
                    </p>
                    <p className="text-5xl font-black text-yellow-500">
                      {auctionState.timer}s
                    </p>
                    <p className="text-xs uppercase">{auctionState.status}</p>
                  </div>
                </div>

                <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-4">
                  {teams.map((t) => (
                    <div
                      key={t.id}
                      className="bg-white border rounded-lg p-4 shadow-sm relative overflow-hidden flex flex-col justify-between"
                    >
                      <div>
                        <p className="font-bold text-lg mb-1">{t.name}</p>
                        <p className="text-sm text-gray-500 mb-3">
                          {t.budget.toFixed(2)} Cr left
                        </p>
                      </div>
                      <div className="flex gap-2 z-10">
                        <button
                          onClick={() =>
                            placeBid(t.id, auctionState.currentBid + customBidStep)
                          }
                          className="px-3 py-2 bg-blue-100 text-blue-700 hover:bg-blue-200 font-semibold rounded shadow-sm text-sm border border-blue-200 w-full"
                        >
                          + {customBidStep} Cr
                        </button>
                      </div>
                      {auctionState.leadingTeamId === t.id && (
                        <div className="absolute top-0 right-0 bottom-0 left-0 border-2 border-blue-500 pointer-events-none rounded-lg" />
                      )}
                    </div>
                  ))}
                </div>

                <div className="mt-8 flex gap-4">
                  <button
                    onClick={startTimer}
                    className="flex-1 py-4 bg-green-600 hover:bg-green-700 text-white font-bold rounded-xl flex justify-center items-center gap-2 shadow-md"
                  >
                    <Play className="w-6 h-6" /> Start/Reset 10s Timer
                  </button>
                  <button
                    onClick={markUnsold}
                    className="flex-1 py-4 bg-red-100 hover:bg-red-200 text-red-700 font-bold rounded-xl flex justify-center items-center gap-2 shadow-sm border border-red-200"
                  >
                    Mark Unsold & End
                  </button>
                </div>

                <div className="mt-6 flex items-center gap-4 bg-gray-50 p-4 rounded-lg">
                  <label className="font-semibold text-gray-700 whitespace-nowrap">
                    Bid Step Amount (Cr):
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={customBidStep}
                    onChange={(e) =>
                      setCustomBidStep(parseFloat(e.target.value))
                    }
                    className="border p-2 rounded w-24 text-center font-bold"
                  />
                </div>
              </div>
            ) : (
              <div className="text-center py-20 bg-gray-50 rounded-xl border border-dashed border-gray-300">
                <Users className="w-16 h-16 text-gray-300 mx-auto mb-4" />
                <p className="text-xl text-gray-500 mb-2">No Active Player</p>
                <p className="text-gray-400">
                  Select a player from the list to start bidding.
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200 h-[calc(100vh-160px)] flex flex-col">
          <div className="flex justify-between items-center mb-4">
            <h2 className="font-bold text-xl flex items-center gap-2">
              <UserPlus className="text-blue-500" /> Player Pool (
              {players.filter((p) => p.status === "unsold").length} left)
            </h2>
          </div>

          <div className="flex-grow overflow-y-auto pr-2 space-y-3 custom-scrollbar">
            {players
              .filter((p) => p.status === "unsold")
              .map((p) => (
                <div
                  key={p.id}
                  className="p-4 bg-gray-50 border border-gray-100 hover:border-blue-300 rounded-xl transition flex justify-between items-center group cursor-pointer"
                  onClick={() => setPlayer(p.id)}
                >
                  <div>
                    <h4 className="font-bold text-gray-900 group-hover:text-blue-600">
                      {p.name}
                    </h4>
                    <p className="text-xs text-gray-500 mt-1">
                      {p.sports.substring(0, 30)}...
                    </p>
                  </div>
                  <div className="bg-white px-3 py-1 rounded shadow-sm border text-sm font-semibold">
                    {p.base_price} Cr
                  </div>
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
