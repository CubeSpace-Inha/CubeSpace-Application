import { describe, expect, it } from "vitest";
import { startAi, type Cube, type Snapshot } from "@cubespace/protocol";
import { aiView, cellName } from "../src/renderer/model/aiWindow";
import { FIXTURES, OK } from "../src/renderer/dev/fixtures";

const B = 1 as const;
const edit = (fn: (s: Snapshot, b: Cube) => void, base: Snapshot = OK) => {
  const s = structuredClone(base);
  fn(
    s,
    s.cubes.find((c) => c.slot === B)!,
  );
  return s;
};
const run = (s: Snapshot, b: Cube, task = "일") => startAi(s, b, task);

describe("cellName", () => {
  it("칸 모양마다 이름을 붙인다", () => {
    expect(cellName([0, 0, 0.5, 1])).toBe("화면 왼쪽 절반");
    expect(cellName([0.5, 0, 1, 0.5])).toBe("화면 오른쪽 위 칸");
    expect(cellName([0.5, 0.5, 1, 1])).toBe("화면 오른쪽 아래 칸");
    expect(cellName([0, 0, 1, 1])).toBe("화면 전체");
    expect(cellName([0, 0, 1, 0.5])).toBe("화면 위 절반");
    expect(cellName([0.25, 0, 0.75, 1])).toBe("화면 가운데 절반");
  });
});

describe("aiView 상태", () => {
  it("작업이 없고 계정이 연결돼 프리셋이 있으면 ready", () => {
    const v = aiView(OK, B);
    expect(v.state).toBe("ready");
    expect(v.name).toBe("웹 앱 개발");
    expect(v.scope).toBe("기획만");
    expect(v.cell).toBe("화면 오른쪽 위 칸");
    expect(v.folder).toBe("cube-space");
    expect(v.effort).toBe(1);
  });
  it("Codex가 없으면 noCodex, 계정이 on이 아니면 noAccount", () => {
    expect(aiView(FIXTURES.noCodex!, B).state).toBe("noCodex");
    expect(aiView(FIXTURES.noAccount!, B).state).toBe("noAccount");
    expect(aiView(FIXTURES.waitAccount!, B).state).toBe("noAccount");
  });
  it("지금 줄이 없으면 noPreset", () => {
    const s = edit((_, b) => (b.settings = []));
    expect(aiView(s, B).state).toBe("noPreset");
    expect(
      aiView(
        edit((_, b) => (b.current = 5)),
        B,
      ).state,
    ).toBe("noPreset");
  });
  it("작업이 있으면 그 phase(계정보다 먼저)", () => {
    expect(aiView(FIXTURES.aiRun!, B).state).toBe("run");
    expect(aiView(FIXTURES.ask!, B).state).toBe("ask");
    expect(aiView(FIXTURES.aiDone!, B).state).toBe("done");
    expect(aiView(FIXTURES.aiFail!, B).state).toBe("fail");
    const halt = edit((s, b) => {
      run(s, b);
      b.ai!.phase = "halt";
    });
    expect(aiView(halt, B).state).toBe("halt");
    const noAcc = edit((s, b) => {
      run(s, b);
      s.account = { state: "none", plan: null };
    });
    expect(aiView(noAcc, B).state).toBe("run");
  });
  it("큐브가 없으면 cube null", () => {
    expect(aiView(OK, 1).cube).not.toBeNull();
    expect(aiView(FIXTURES.empty!, B).cube).toBeNull();
  });
});

describe("aiView 과정 줄", () => {
  it("범위가 기획만이면 on은 기획만 참이다", () => {
    const v = aiView(OK, B);
    expect(v.pipe.length).toBeGreaterThan(1);
    expect(v.pipe.filter((x) => x.on).map((x) => x.key)).toEqual(["plan"]);
    expect(v.pipe[0]).toMatchObject({ on: true, now: true, done: false });
    expect(v.stage?.key).toBe("plan");
    expect(v.tasks.length).toBeGreaterThan(0);
  });
  it("전체 과정이면 모두 on", () => {
    const s = edit((_, b) => (b.settings[0] = { usage: "u1", stage: "all" }));
    const v = aiView(s, B);
    expect(v.scope).toBe("전체 과정");
    expect(v.pipe.every((x) => x.on)).toBe(true);
  });
  it("구현만으로 도는 중이면 구현이 now", () => {
    const s = edit((s2, b) => {
      b.settings = [{ usage: "u3", stage: "implement" }]; // u3 구현
      run(s2, b);
    });
    const v = aiView(s, B);
    expect(v.scope).toBe("구현만");
    expect(v.pipe.filter((x) => x.on).map((x) => x.key)).toEqual(["implement"]);
    expect(v.pipe.find((x) => x.now)?.key).toBe("implement");
    expect(v.stage?.key).toBe("implement");
  });
  it("전체 과정 둘째를 하는 중이면 첫째는 done, 둘째가 now", () => {
    const v = aiView(FIXTURES.aiRun!, B);
    expect(v.pipe.map((x) => [x.on, x.done, x.now])).toEqual([
      [true, true, false],
      [true, false, true],
      [true, false, false],
      ...v.pipe.slice(3).map(() => [true, false, false]),
    ]);
  });
  it("끝나면 작업의 과정이 모두 done이고 now는 없다", () => {
    const v = aiView(FIXTURES.aiDone!, B);
    expect(v.pipe.filter((x) => x.on).every((x) => x.done)).toBe(true);
    expect(v.pipe.some((x) => x.now)).toBe(false);
  });
  it("도는 중에 프리셋을 지워도 이름과 과정 줄은 작업의 것이다", () => {
    const s = edit((s2, b) => {
      b.settings[0] = { usage: "u1", stage: "all" };
      run(s2, b);
      s2.usages = s2.usages.filter((u) => u.id !== "u1");
    });
    const v = aiView(s, B);
    expect(v.name).toBe("웹 앱 개발");
    expect(v.scope).toBe("전체 과정");
    expect(v.pipe.map((x) => x.key)).toEqual(s.cubes[1]!.ai!.stages.map((x) => x.key));
    expect(v.pipe.every((x) => x.on)).toBe(true);
  });
  it("과정이 다른 프리셋으로 덮어써지면 작업의 과정만 보인다", () => {
    const s = edit((s2, b) => {
      b.settings[0] = { usage: "u1", stage: "all" };
      run(s2, b);
      const u = s2.usages.find((x) => x.id === "u1")!;
      u.name = "바뀐 이름";
      u.stages = u.stages.slice().reverse(); // 차례가 달라짐
    });
    const v = aiView(s, B);
    expect(v.name).toBe("웹 앱 개발");
    expect(v.pipe.map((x) => x.key)).toEqual(s.cubes[1]!.ai!.stages.map((x) => x.key));
  });
  it("작업의 과정이 일부이고 프리셋이 그대로면 프리셋의 과정 전부, on은 작업의 것", () => {
    const s = edit((s2, b) => {
      b.settings = [{ usage: "u3", stage: "implement" }]; // u3 구현만
      run(s2, b);
    });
    const v = aiView(s, B);
    expect(v.pipe.length).toBe(s.usages.find((u) => u.id === "u3")!.stages.length);
    expect(v.pipe.filter((x) => !x.on).length).toBe(v.pipe.length - 1);
  });
});

describe("aiView 나머지", () => {
  it("스킬은 지금 과정의 것만, 받아 둔 것은 ok", () => {
    const s = edit((s2) => {
      s2.skills[0]!.installed = true;
      s2.skills[1]!.installed = false;
      s2.usages.find((u) => u.id === "u1")!.stages[0]!.skills = [s2.skills[0]!.id, s2.skills[1]!.id, "없는-것"];
    });
    expect(aiView(s, B).skills).toEqual([
      { id: s.skills[0]!.id, name: "frontend-design", ok: true },
      { id: s.skills[1]!.id, name: "theme-factory", ok: false },
      { id: "없는-것", name: "없는-것", ok: false },
    ]);
  });
  it("작업 폴더는 마지막 폴더 이름, 없으면 빈 글", () => {
    expect(
      aiView(
        edit((s) => (s.settings.prefs.workDir = "C:\\Users\\me\\proj\\")),
        B,
      ).folder,
    ).toBe("proj");
    expect(
      aiView(
        edit((s) => (s.settings.prefs.workDir = "")),
        B,
      ).folder,
    ).toBe("");
  });
  it("일하는 동안(run · ask)만 폴더는 작업에 담긴 것이고, 그 밖(끝난 뒤 · 작업 없음)은 다음 작업이 쓸 설정의 것이다", () => {
    for (const phase of ["run", "ask", "done", "halt", "fail"] as const) {
      const s = edit((s2, b) => {
        run(s2, b); // 작업의 폴더는 cube-space
        b.ai!.phase = phase;
        s2.settings.prefs.workDir = "/Users/me/other-proj";
      });
      expect(aiView(s, B).folder).toBe(phase === "run" || phase === "ask" ? "cube-space" : "other-proj");
    }
    const noPreset = edit((s2, b) => {
      run(s2, b);
      b.ai!.phase = "done";
      b.settings = [];
      s2.settings.prefs.workDir = "/Users/me/other-proj";
    });
    expect(aiView(noPreset, B)).toMatchObject({ noPreset: true, folder: "other-proj" });
    expect(
      aiView(
        edit((s) => (s.settings.prefs.workDir = "/Users/me/other-proj")),
        B,
      ).folder,
    ).toBe("other-proj");
  });
  it("칸이 없으면 cell은 빈 글, 세기 고치는 중이면 effortEdit", () => {
    const s = edit((s2, b) => {
      s2.layout = [];
      b.effortEdit = true;
      b.effort = 2;
    });
    const v = aiView(s, B);
    expect(v.cell).toBe("");
    expect(v.effortEdit).toBe(true);
    expect(v.effort).toBe(2);
  });
});

describe("aiView 입력칸 줄(다음 작업)", () => {
  // B의 전환 목록: 0 = u1 전체 과정(A), 1 = u3 구현만(B). u1 전체로 시켜 마지막 과정(검토, 읽기)까지 끝낸 작업
  const finished = (s: Snapshot, b: Cube, phase: "done" | "halt" | "fail" = "done") => {
    b.settings = [
      { usage: "u1", stage: "all" },
      { usage: "u3", stage: "implement" },
    ];
    b.current = 0;
    run(s, b);
    b.ai!.at = b.ai!.stages.length - 1;
    b.ai!.phase = phase;
  };
  const skillIds = (s: Snapshot) => {
    const u1 = s.usages.find((u) => u.id === "u1")!;
    u1.stages[0]!.skills = [s.skills[1]!.id]; // 기획
    u1.stages[3]!.skills = ["x-review"]; // 검토
    s.usages.find((u) => u.id === "u3")!.stages.find((x) => x.key === "implement")!.skills = [s.skills[0]!.id];
  };

  it("끝난 작업(A의 마지막 읽기 과정)이 있고 지금 줄이 B면, 머리는 작업의 것 · 입력칸 줄은 B의 첫 과정이다", () => {
    for (const phase of ["done", "halt", "fail"] as const) {
      const s = edit((s2, b) => {
        skillIds(s2);
        finished(s2, b, phase);
        b.current = 1;
      });
      const v = aiView(s, B);
      expect(v.state).toBe(phase);
      expect(v.name).toBe("웹 앱 개발");
      expect(v.stage?.key).toBe("review");
      expect(v.input).toMatchObject({ key: "implement", access: "write" });
      expect(v.skills.map((x) => x.id)).toEqual([s.skills[0]!.id]);
      expect(v.noPreset).toBe(false);
    }
  });

  it("같은 프리셋으로 마지막 과정까지 끝났으면 입력칸 줄은 첫 과정(기획)의 스킬이다", () => {
    const s = edit((s2, b) => {
      skillIds(s2);
      finished(s2, b);
    });
    const v = aiView(s, B);
    expect(v.stage?.key).toBe("review");
    expect(v.input).toMatchObject({ key: "plan", access: "read" });
    expect(v.skills.map((x) => x.id)).toEqual([s.skills[1]!.id]);
  });

  it("일하는 동안(run · ask)은 입력칸 줄이 하는 중인 과정이다(지금 줄이 바뀌어도)", () => {
    for (const phase of ["run", "ask"] as const) {
      const s = edit((s2, b) => {
        skillIds(s2);
        finished(s2, b);
        b.ai!.phase = phase;
        b.current = 1;
      });
      const v = aiView(s, B);
      expect(v.input).toMatchObject({ key: "review", access: "read" });
      expect(v.skills.map((x) => x.id)).toEqual(["x-review"]);
      expect(v.noPreset).toBe(false);
    }
  });

  it("missing은 다음에 보내면 돌 모든 과정에서 아직 받지 않은 스킬이다(받음 · 사용 안 함 · 철회 · 목록에 없음은 뺀다)", () => {
    const s = edit((s2, b) => {
      const [a, c, d, e] = s2.skills;
      for (const k of [a!, c!, d!, e!]) k.installed = false;
      a!.installed = true;
      e!.state = "revoked";
      s2.settings.prefs.blockedSkills = [d!.id];
      const u1 = s2.usages.find((u) => u.id === "u1")!;
      for (const x of u1.stages) x.skills = [];
      u1.stages[0]!.skills = [a!.id, c!.id]; // 기획: 받은 것 · 못 받은 것
      u1.stages[2]!.skills = [c!.id, d!.id, e!.id, "x-none"]; // 뒤 과정: 겹침 · 사용 안 함 · 철회 · 목록에 없음
      b.settings = [{ usage: "u1", stage: "all" }];
      b.current = 0;
    });
    const c = s.skills[1]!;
    expect(aiView(s, B).missing).toEqual([{ id: c.id, name: c.name }]);
    // 한 과정만 고르면 그 과정의 스킬만 본다
    const only = edit((s2, b) => (b.settings = [{ usage: "u1", stage: s2.usages[0]!.stages[1]!.key }]), s);
    expect(aiView(only, B).missing).toEqual([]);
    // 일하는 동안은 묻지 않는다
    const working = edit((s2, b) => run(s2, b), s);
    expect(aiView(working, B).missing).toEqual([]);
  });

  it("끝난 작업이 있고 지금 줄(또는 그 프리셋)이 없으면 noPreset이고 입력칸 줄에 과정 · 스킬이 없다", () => {
    for (const drop of [(b: Cube) => (b.settings = []), (_: Cube, s: Snapshot) => (s.usages = [])]) {
      const s = edit((s2, b) => {
        finished(s2, b);
        drop(b, s2);
      });
      const v = aiView(s, B);
      expect(v.state).toBe("done");
      expect(v.ai?.flow).toEqual([]);
      expect(v.noPreset).toBe(true);
      expect(v.input).toBeNull();
      expect(v.skills).toEqual([]);
    }
    expect(aiView(OK, B).noPreset).toBe(false);
  });
});

describe("aiView 지워진 프리셋", () => {
  it("작업의 프리셋이 지워지면 지금 줄이 가리키는 다른 프리셋의 과정을 빌리지 않는다", () => {
    const s = edit((s2, b) => {
      b.settings = [
        { usage: "u1", stage: "plan" },
        { usage: "u5", stage: "all" }, // u1과 같은 틀(dev)이라 과정 key가 겹친다
      ];
      b.current = 0;
      run(s2, b);
      b.current = 1;
      s2.usages = s2.usages.filter((u) => u.id !== "u1");
    });
    const v = aiView(s, B);
    expect(v.state).toBe("run");
    expect(v.name).toBe("웹 앱 개발");
    expect(v.pipe.map((x) => x.key)).toEqual(["plan"]);
    expect(v.small).toBe(false); // dev 틀의 기획만이라 간단이 아니다
  });
});

describe("aiView small", () => {
  // u1을 간단 틀(과정 하나 "do")로 바꾼다
  const quick = (s: Snapshot) => {
    const u = s.usages.find((x) => x.id === "u1")!;
    u.frame = "quick";
    u.stages = [{ ...u.stages[0]!, key: "do", title: "바로 하기" }];
  };
  const own = (s: Snapshot, b: Cube) => {
    b.settings[0] = { usage: "u1", stage: "all" };
    b.current = 0;
    run(s, b);
  };
  it("기획만 돌리는 있는 dev 프리셋은 small이 아니다", () => {
    const s = edit((s2, b) => {
      b.settings[0] = { usage: "u1", stage: "plan" };
      b.current = 0;
      run(s2, b);
    });
    expect(s.cubes[1]!.ai!.stages).toHaveLength(1);
    expect(aiView(s, B).small).toBe(false);
  });
  it("있는 간단 프리셋의 작업은 small이다", () => {
    expect(
      aiView(
        edit((s, b) => (quick(s), own(s, b))),
        B,
      ).small,
    ).toBe(true);
  });
  it("작업 중 프리셋이 지워지면: 간단의 과정이면 small, dev의 기획만이면 아니다", () => {
    const q = edit((s, b) => {
      quick(s);
      own(s, b);
      s.usages = s.usages.filter((u) => u.id !== "u1");
    });
    expect(aiView(q, B).small).toBe(true);
    const d = edit((s, b) => {
      b.settings[0] = { usage: "u1", stage: "plan" };
      b.current = 0;
      run(s, b);
      s.usages = s.usages.filter((u) => u.id !== "u1");
    });
    expect(aiView(d, B).small).toBe(false);
  });
});

it("간단 틀에서 단계를 추가하면 단계를 모두 펼치고 검토한 권한을 표시한다", () => {
  const s = edit((state, b) => {
    const u = state.usages.find((x) => x.id === "u1")!;
    u.frame = "quick";
    u.customStages = true;
    u.stages = [
      { ...u.stages[0]!, key: "do", access: "read" },
      { ...u.stages[1]!, key: "final" },
    ];
    b.settings = [{ usage: u.id, stage: "all" }];
  });
  const view = aiView(s, B);
  expect(view.small).toBe(false);
  expect(view.input?.access).toBe("read");
});

it("작업 중 새 판에 단계가 추가돼도 전체 과정 표시와 이름은 실행을 시작한 판을 따른다", () => {
  const s = edit((state, b) => {
    b.settings = [{ usage: "u1", stage: "all" }];
    run(state, b);
    const u = state.usages.find((x) => x.id === "u1")!;
    u.stages[0]!.title = "다른 이름";
    u.stages.push({ ...u.stages[0]!, key: "append" });
  });
  expect(aiView(s, B).pipe.map((x) => x.title)).toEqual(["기획", "설계", "구현", "검토"]);
});
