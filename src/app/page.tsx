import { DebateWorkspace } from "@/components/DebateWorkspace";
import { listDebates } from "@/lib/db";
import { getRuntimeConfig } from "@/lib/llm";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const initialDebates = listDebates(60);
  const runtimeConfig = getRuntimeConfig();

  return (
    <DebateWorkspace
      initialDebates={initialDebates}
      runtimeConfig={runtimeConfig}
    />
  );
}
