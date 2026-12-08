import type { Limits } from "./config";
import { postPreset } from "./presets";
import { postDraft } from "./drafts";
import { postGuides } from "./guides";
import { postFeedback } from "./feedback";
import { codeOf, fail } from "./http";
import { postInstall } from "./installs";
import type { ServerLibrary } from "./library";
import type { DraftPrompt, Llm } from "./llm";
import { postSkillLikes } from "./skillLikes";
import type { Repo } from "./repo";

export type Ctx = { ip: string; now: number };
export type Deps = {
  repo: Repo;
  library: ServerLibrary;
  limits: Limits;
  llm: Llm;
  prompt: DraftPrompt;
  promptVersions: string[]; // 평가가 실어 올 수 있는 프롬프트 판(prompts/index.ts)
  newId(): string;
  newKey(): string;
  ipSecret: string;
};

// name은 로그에 적는 길 이름이다(요청 경로 원문은 적지 않는다)
type Route = { name: string; run(body: unknown, req: Request, ctx: Ctx): Promise<Response> };

const BAD = Symbol("bad");

async function readJson(req: Request): Promise<unknown> {
  const text = await req.text();
  // 본문 없는 POST(키 받기)는 JSON 오류가 아니다
  if (text === "") return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return BAD;
  }
}

export function createHandler(d: Deps): (req: Request, ctx: Ctx) => Promise<Response> {
  const routes = new Map<string, Route>([
    ["POST /installs", { name: "installs", run: (_body, _req, ctx) => postInstall(d, ctx) }],
    ["POST /revisions", { name: "revisions", run: (body, req, ctx) => postPreset(d, "revisions", body, req, ctx) }],
    ["POST /reviews", { name: "reviews", run: (body, req, ctx) => postPreset(d, "reviews", body, req, ctx) }],
    ["POST /drafts", { name: "drafts", run: (body, req, ctx) => postDraft(d, body, req, ctx) }],
    ["POST /guides", { name: "guides", run: (body, req) => postGuides(d, body, req) }],
    ["POST /skill-likes", { name: "skill-likes", run: (body, req) => postSkillLikes(d, body, req) }],
    ["POST /feedback", { name: "feedback", run: (body, req, ctx) => postFeedback(d, body, req, ctx) }],
    [
      "GET /library",
      {
        name: "library",
        run: async () => new Response(d.library.body, { status: 200, headers: { "content-type": "application/json" } }),
      },
    ],
  ]);

  return async (req, ctx) => {
    const route = routes.get(`${req.method} ${new URL(req.url).pathname}`);
    let res: Response;
    try {
      if (!route) res = fail(404, "notFound");
      else if (req.method !== "POST") res = await route.run(undefined, req, ctx);
      else {
        const body = await readJson(req);
        res = body === BAD ? fail(400, "bad") : await route.run(body, req, ctx);
      }
    } catch {
      // 원본 오류에는 본문 · 키가 섞일 수 있어 로그에 싣지 않는다
      res = fail(500, "server");
    }
    console.log(`[server] ${req.method} ${route?.name ?? "notFound"} ${res.status} ${codeOf(res) ?? "-"}`);
    return res;
  };
}
