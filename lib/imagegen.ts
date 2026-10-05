import "server-only";

// Image generation for @polaroid, via Cloudflare Workers AI (free: 10,000
// neurons/day per Cloudflare account). FLUX.2 [klein] 4B costs 26.05 neurons
// per 512×512 output tile, so the default 1024×768 (3 tiles) is ~78 neurons:
// about 128 images a day, shared by all users.

const MODEL = process.env.NORTHPOLE_IMAGE_MODEL || "@cf/black-forest-labs/flux-2-klein-4b";
export const IMAGE_SIZE = { width: 1024, height: 768 };
const TIMEOUT_MS = 100_000;

export const imageGenConfigured = () => !!process.env.CLOUDFLARE_ACCOUNT_ID && !!process.env.CLOUDFLARE_AI_TOKEN;

export const dailyImageLimit = () => Math.max(0, Number(process.env.NORTHPOLE_IMAGE_DAILY_LIMIT ?? 5) || 0);

export class ImageGenError extends Error {}

function sniff(bytes: Buffer): string {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (bytes.subarray(8, 12).toString() === "WEBP") return "image/webp";
  return "image/png";
}

export async function generateImage(prompt: string): Promise<{ bytes: Buffer; mime: string }> {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_AI_TOKEN;
  if (!account || !token) throw new ImageGenError("Image generation isn't set up yet.");

  const url = `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${MODEL}`;
  // FLUX.2 models take multipart form fields; FLUX.1 [schnell] takes JSON.
  const isFlux1 = MODEL.includes("flux-1");
  let body: BodyInit;
  if (isFlux1) {
    body = JSON.stringify({ prompt, steps: 4 });
  } else {
    const form = new FormData();
    form.append("prompt", prompt);
    form.append("width", String(IMAGE_SIZE.width));
    form.append("height", String(IMAGE_SIZE.height));
    body = form;
  }

  // Free-tier generations queue: 20-50 s is normal, so allow well beyond that.
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, ...(isFlux1 ? { "Content-Type": "application/json" } : {}) },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    console.error(`[northpole] image generation ${timedOut ? "timed out" : "network error"}:`, e);
    throw new ImageGenError(
      timedOut
        ? "The image generator is busy and didn't finish in time. This didn't use one of your polaroids - try again in a minute."
        : "Couldn't reach the image generator. This didn't use one of your polaroids - try again.",
    );
  }
  const data = (await res.json().catch(() => null)) as {
    success?: boolean;
    result?: { image?: string };
    errors?: { message?: string; code?: number }[];
  } | null;

  if (!res.ok || !data?.result?.image) {
    const msg = data?.errors?.map((e) => e.message).join("; ") || `HTTP ${res.status}`;
    console.error("[northpole] image generation failed:", msg);
    if (res.status === 429 || /neuron|quota|limit|allocation/i.test(msg)) {
      throw new ImageGenError("NorthPole's shared image budget for today is used up. It resets at 00:00 UTC.");
    }
    if (/nsfw|safety|flagged|policy/i.test(msg)) throw new ImageGenError("That image request was blocked by the safety filter. Try rephrasing it.");
    throw new ImageGenError("The image couldn't be generated right now. Please try again.");
  }

  const bytes = Buffer.from(data.result.image, "base64");
  return { bytes, mime: sniff(bytes) };
}
