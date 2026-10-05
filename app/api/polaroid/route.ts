import { dailyImageLimit, imageGenConfigured } from "@/lib/imagegen";
import { errorResponse, imagesGeneratedToday } from "@/lib/store";

/** Remaining @polaroid images for the signed-in user today. */
export async function GET() {
  try {
    const configured = imageGenConfigured();
    const limit = dailyImageLimit();
    const used = configured ? await imagesGeneratedToday() : 0;
    return Response.json({ configured, limit, used, remaining: Math.max(0, limit - used) });
  } catch (e) {
    return errorResponse(e);
  }
}
