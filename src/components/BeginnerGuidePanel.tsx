interface BeginnerGuidePanelProps {
  onClose: () => void;
}

export function BeginnerGuidePanel({ onClose }: BeginnerGuidePanelProps) {
  return (
    <div className="w-full max-w-3xl max-h-[92%] rounded-2xl bg-[#0A132B]/95 border border-sky-400/20 p-6 sm:p-8 flex flex-col gap-5 shadow-2xl overflow-y-auto">
      <div>
        <h2 className="font-[var(--font-display)] text-2xl font-bold text-[#F0F6FF]">
          Project Guide &amp; Local Setup
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          Run the standalone HTML5 frontend and Python FastAPI backend locally in VS Code on Windows.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-slate-300 leading-relaxed border-t border-sky-400/15 pt-4">
        <div>
          <h3 className="font-semibold text-[#00F0FF] mb-1.5">How the Game Works</h3>
          <ul className="space-y-1.5 text-slate-300">
            <li>
              <strong className="text-white">Game Loop:</strong> Uses{" "}
              <code className="font-mono text-xs text-[#22FF88]">requestAnimationFrame</code> with
              delta-time (<code className="font-mono text-xs">dt</code>) so speed is consistent at 60 FPS.
            </li>
            <li>
              <strong className="text-white">Jumping Physics:</strong> Gravity pulls the runner down
              every frame; pressing Jump applies upward velocity, with a second air-boost jump.
            </li>
            <li>
              <strong className="text-white">Collision Detection:</strong> Axis-Aligned Bounding
              Boxes (AABB) check player bounds against 4 obstacle types.
            </li>
            <li>
              <strong className="text-white">Scoring &amp; API:</strong> Distance + 25-point neon
              coins total your score, saved via <code className="font-mono text-xs">fetch()</code> to{" "}
              <code className="font-mono text-xs">/api/scores</code>.
            </li>
          </ul>
        </div>

        <div>
          <h3 className="font-semibold text-[#00F0FF] mb-1.5">Windows Terminal Commands</h3>
          <pre className="rounded-xl bg-[#060B19] border border-sky-400/15 p-3 font-mono text-xs text-slate-200 overflow-x-auto leading-relaxed">
{`cd NEON-SPRINT\\backend
python -m venv venv
venv\\Scripts\\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000`}
          </pre>
          <p className="text-xs text-slate-400 mt-2">
            Open <code className="font-mono text-[#00F0FF]">http://127.0.0.1:8000/</code> in Chrome
            or launch <code className="font-mono">frontend/index.html</code> with VS Code Live Server.
          </p>
        </div>
      </div>

      <div className="flex items-center justify-end gap-3 pt-2 border-t border-sky-400/15">
        <button
          type="button"
          onClick={onClose}
          className="rounded-xl bg-[#132247] border border-sky-400/25 px-5 py-2 text-sm font-semibold text-[#F0F6FF] hover:border-[#00F0FF] transition-colors cursor-pointer"
        >
          Back to Game
        </button>
      </div>
    </div>
  );
}
