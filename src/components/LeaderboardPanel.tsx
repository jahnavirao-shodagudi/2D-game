import { RefreshCw } from "lucide-react";
import type { ScoreEntry } from "../types/game";

interface LeaderboardPanelProps {
  scores: ScoreEntry[];
  loading: boolean;
  isOffline: boolean;
  latestId: string | null;
  onRefresh: () => void;
  onPlay: () => void;
  onBackToMenu: () => void;
}

function formatShortDate(iso?: string): string {
  if (!iso) return "-";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function LeaderboardPanel({
  scores,
  loading,
  isOffline,
  latestId,
  onRefresh,
  onPlay,
  onBackToMenu,
}: LeaderboardPanelProps) {
  return (
    <div className="w-full max-w-2xl max-h-[92%] rounded-2xl bg-[#0A132B]/95 border border-sky-400/20 p-6 sm:p-8 flex flex-col gap-5 shadow-2xl">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-[var(--font-display)] text-2xl font-bold text-[#F0F6FF]">
            Top 20 Leaderboard
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            {isOffline
              ? "Offline mode active — showing scores saved in your browser."
              : "Global rankings persisted on the server."}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl bg-[#132247] border border-sky-400/25 px-4 py-2 text-sm font-semibold text-[#F0F6FF] hover:border-[#00F0FF] hover:text-[#00F0FF] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      <div className="overflow-y-auto max-h-[300px] border-y border-sky-400/15">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-400 sticky top-0 bg-[#0A132B]">
              <th className="py-2.5 px-2 font-semibold">Rank</th>
              <th className="py-2.5 px-2 font-semibold">Runner</th>
              <th className="py-2.5 px-2 font-semibold text-right">Score</th>
              <th className="py-2.5 px-2 font-semibold text-right">Coins</th>
              <th className="py-2.5 px-2 font-semibold text-right">Date</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-400">
                  Loading leaderboard...
                </td>
              </tr>
            ) : scores.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-400">
                  No runs recorded yet. Play a round to claim #1.
                </td>
              </tr>
            ) : (
              scores.slice(0, 20).map((entry, idx) => {
                const isLatest = latestId !== null && entry.id === latestId;
                return (
                  <tr
                    key={entry.id}
                    className={`border-t border-sky-400/10 ${
                      isLatest ? "bg-[#00F0FF]/10" : ""
                    }`}
                  >
                    <td
                      className={`py-2.5 px-2 font-mono tabular-nums ${
                        idx < 3 ? "text-[#22FF88] font-bold" : "text-slate-300"
                      }`}
                    >
                      #{idx + 1}
                    </td>
                    <td className="py-2.5 px-2 font-medium text-[#F0F6FF]">
                      {entry.player_name}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-[#00F0FF]">
                      {entry.score}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">
                      {entry.coins}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-400">
                      {formatShortDate(entry.created_at)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <button
          type="button"
          onClick={onPlay}
          className="rounded-xl bg-[#00F0FF] px-6 py-2.5 text-sm font-bold text-[#041022] hover:brightness-110 transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          Play Game
        </button>
        <button
          type="button"
          onClick={onBackToMenu}
          className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Main Menu
        </button>
      </div>
    </div>
  );
}
