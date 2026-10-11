import { buildGraph } from "@/lib/graph";
import { errorResponse, read } from "@/lib/store";

/** The learner's whole knowledge graph (titles, states and edges - no lesson text). */
export async function GET() {
  try {
    return Response.json(buildGraph(await read()));
  } catch (e) {
    return errorResponse(e);
  }
}
