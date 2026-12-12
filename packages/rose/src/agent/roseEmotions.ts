export const ROSE_EMOTIONS: Record<string, string> = {
  happy: "/rose/happy.webp",
  bright: "/rose/bright.webp",
  coding: "/rose/coding.webp",
  confused: "/rose/confused.webp",
  researching: "/rose/researching.webp",
  sad: "/rose/sad.webp",
  sleeping: "/rose/sleeping.webp",
  surprised: "/rose/surprised.webp",
  thinking: "/rose/thinking.webp",
};

export function extractEmotion(text: string): { cleanText: string; emotion: string } {
  if (!text) return { cleanText: "", emotion: "happy" };
  let emotion = "happy";
  const match = text.match(/<emotion>(.*?)<\/emotion>/i);
  if (match) {
    const candidate = match[1].trim().toLowerCase();
    if (ROSE_EMOTIONS[candidate]) {
      emotion = candidate;
    }
  }

  // Strip both complete and trailing incomplete <emotion... tags so they never show in UI
  const cleanText = text
    .replace(/<emotion>[\s\S]*?<\/emotion>/gi, "")
    .replace(/<emotion[\s\S]*?$/gi, "")
    .trim();

  return { cleanText, emotion };
}
