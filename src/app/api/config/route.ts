import { NextResponse } from "next/server";
import { getRuntimeConfig } from "@/lib/llm";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getRuntimeConfig());
}
