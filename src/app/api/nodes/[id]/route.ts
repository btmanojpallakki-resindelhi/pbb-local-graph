import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { deleteNode, getNodeById, updateNode } from "@/lib/nodeRepository";

export const runtime = "nodejs";

const updateNodeSchema = z.object({
  title: z.string().trim().min(1).max(140).optional(),
  content: z.string().trim().min(1).optional(),
  project: z.string().trim().max(120).optional().nullable(),
  tags: z.array(z.string().trim().max(40)).optional(),
  source: z.string().trim().max(120).optional().nullable(),
});

function parseNodeId(raw: string) {
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function GET(_: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const nodeId = parseNodeId(id);
  if (!nodeId) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  const node = getNodeById(nodeId);
  if (!node) {
    return NextResponse.json({ error: "Node not found" }, { status: 404 });
  }

  return NextResponse.json({ data: node });
}

export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const nodeId = parseNodeId(id);
  if (!nodeId) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  try {
    const payload = await request.json();
    const parsed = updateNodeSchema.parse(payload);
    if (Object.keys(parsed).length === 0) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }

    const node = await updateNode(nodeId, parsed);
    if (!node) {
      return NextResponse.json({ error: "Node not found" }, { status: 404 });
    }

    return NextResponse.json({ data: node });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid request", details: error.issues }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to update node" }, { status: 500 });
  }
}

export async function DELETE(_: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const nodeId = parseNodeId(id);
  if (!nodeId) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  const deleted = deleteNode(nodeId);
  if (!deleted) {
    return NextResponse.json({ error: "Node not found" }, { status: 404 });
  }

  return NextResponse.json({ data: { id: nodeId, deleted: true } });
}
