import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Scale } from "lucide-react";
import { DebateArena } from "@/components/DebateArena";
import { getDebateById } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function ShareDebatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const debate = getDebateById(id);

  if (!debate) {
    notFound();
  }

  return (
    <div className="min-h-screen bg-[#FAFAFA]">
      <nav className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-white">
              <Scale className="h-3.5 w-3.5" />
            </span>
            <span className="text-sm font-semibold tracking-tight text-slate-900">
              双想炮 · DualBang
            </span>
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            发起新的思辨
          </Link>
        </div>
      </nav>

      <main className="px-4 py-8 sm:px-6">
        <DebateArena debate={debate} isShareView />
      </main>
    </div>
  );
}
