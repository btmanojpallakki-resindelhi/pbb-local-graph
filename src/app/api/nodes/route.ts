import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { createNode, listNodes, SearchMode } from "@/lib/nodeRepository";

export const runtime = "nodejs";

const createNodeSchema = z.object({
  title: z.string().trim().min(1).max(140),
  content: z.string().trim().min(1),
  project: z.string().trim().max(120).optional().nullable(),
  tags: z.array(z.string().trim().max(40)).optional(),
  source: z.string().trim().max(120).optional().nullable(),
});

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q") ?? undefined;
  const modeParam = request.nextUrl.searchParams.get("mode");
  const mode: SearchMode = modeParam === "semantic" ? "semantic" : "keyword";
  const nodes = await listNodes(query, mode);
  return NextResponse.json({ data: nodes });
}

export async function POST(request: NextRequest) {
  try {
    const payload = await request.json();
    const parsed = createNodeSchema.parse(payload);
    const node = await createNode(parsed);
    return NextResponse.json({ data: node }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid request", details: error.issues }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to create node" }, { status: 500 });
  }
}
