// @bun
// supervisor.ts
import { createServer, connect } from "net";
import { cpSync, existsSync, realpathSync, rmSync } from "fs";
import { join, normalize } from "path";
var FRONT_PORT = Number(process.env.PORT ?? 8741);
var INTERNAL_PORTS = (process.env.LP_FRONT_PORTS ?? "18081,18082").split(",").map((s) => Number(s.trim())).filter((n) => Number.isFinite(n) && n > 0);
var POLL_MS = 5000;
var HEALTH_TIMEOUT_MS = 60000;
var DRAIN_GRACE_MS = 15000;
var KILL_AFTER_MS = 5000;
function log(msg) {
  console.log(`[supervisor] ${msg}`);
}
var CLIENT_DIST = process.env.LP_CLIENT_DIST;
if (!CLIENT_DIST || INTERNAL_PORTS.length < 2) {
  console.error("[supervisor] LP_CLIENT_DIST and two LP_FRONT_PORTS are required");
  process.exit(1);
}
var LINK_PATH = normalize(join(CLIENT_DIST, "..", ".."));
function currentWorktree() {
  try {
    return realpathSync(LINK_PATH);
  } catch {
    return null;
  }
}
function bundlePaths(worktree) {
  return {
    server: join(worktree, "log-platform", "server", "server.mjs"),
    dist: join(worktree, "log-platform", "app")
  };
}
var STAGE_ROOT = process.env.LP_STAGE_DIR ?? join(process.env.TMPDIR ?? "/tmp", "lp-supervisor");
function stageBundle(worktree, id) {
  const root = join(STAGE_ROOT, `child-${id}`);
  rmSync(root, { recursive: true, force: true });
  cpSync(join(worktree, "log-platform"), root, { recursive: true });
  return {
    root,
    server: join(root, "server", "server.mjs"),
    dist: join(root, "app")
  };
}
var nextChildId = 1;
var active = null;
var handoverBusy = false;
var handoverPending = false;
var shuttingDown = false;
function spawnChild(worktree, port) {
  const id = nextChildId++;
  const staged = stageBundle(worktree, id);
  const proc = Bun.spawn(["bun", staged.server], {
    env: {
      ...process.env,
      PORT: String(port),
      LP_CLIENT_DIST: staged.dist,
      LP_SUPERVISED: "1"
    },
    stdout: "inherit",
    stderr: "inherit"
  });
  const child = {
    id,
    worktree,
    stageRoot: staged.root,
    port,
    proc,
    sockets: new Set,
    stopping: false,
    exited: false
  };
  proc.exited.then((code) => {
    child.exited = true;
    log(`child #${child.id} (port ${port}) exited with code ${code}`);
    for (const s of child.sockets)
      s.destroy();
    child.sockets.clear();
    rmSync(child.stageRoot, { recursive: true, force: true });
    if (shuttingDown || child.stopping)
      return;
    if (active === child) {
      active = null;
      const target = currentWorktree() ?? worktree;
      log(`active child died; restarting on ${target}`);
      startAndActivate(target).catch((e) => log(`restart failed: ${e instanceof Error ? e.message : e}`));
    }
  });
  return child;
}
async function waitHealthy(child) {
  const deadline = Date.now() + HEALTH_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (child.exited)
      return false;
    try {
      const res = await fetch(`http://127.0.0.1:${child.port}/`, {
        signal: AbortSignal.timeout(2000)
      });
      if (res.status === 200) {
        await res.text().catch(() => "");
        return true;
      }
    } catch {}
    await Bun.sleep(250);
  }
  return false;
}
function stopChild(child) {
  if (child.exited || child.stopping)
    return;
  child.stopping = true;
  const kill = () => {
    if (!child.exited) {
      try {
        child.proc.kill("SIGKILL");
      } catch {}
    }
  };
  const term = () => {
    if (child.exited)
      return;
    try {
      child.proc.kill("SIGTERM");
    } catch {}
    setTimeout(kill, KILL_AFTER_MS).unref?.();
  };
  if (child.sockets.size === 0) {
    term();
    return;
  }
  const started = Date.now();
  const timer = setInterval(() => {
    if (child.exited || child.sockets.size === 0 || Date.now() - started > DRAIN_GRACE_MS) {
      clearInterval(timer);
      term();
    }
  }, 200);
  timer.unref?.();
}
async function startAndActivate(worktree) {
  const port = INTERNAL_PORTS.find((p) => p !== active?.port) ?? INTERNAL_PORTS[0];
  const child = spawnChild(worktree, port);
  log(`child #${child.id} starting on port ${port} from ${worktree}`);
  const ok = await waitHealthy(child);
  if (!ok) {
    log(`child #${child.id} never became healthy; stopping it`);
    stopChild(child);
    throw new Error("new child failed health check");
  }
  const old = active;
  active = child;
  log(`child #${child.id} is now active (port ${port})`);
  if (old && old !== child)
    stopChild(old);
}
async function handover(worktree) {
  if (handoverBusy) {
    handoverPending = true;
    return;
  }
  handoverBusy = true;
  try {
    await startAndActivate(worktree);
  } catch (e) {
    log(`handover failed: ${e instanceof Error ? e.message : e}`);
  } finally {
    handoverBusy = false;
    if (handoverPending && !shuttingDown) {
      handoverPending = false;
      const wt = currentWorktree();
      if (wt && wt !== active?.worktree)
        handover(wt);
    }
  }
}
var front = createServer((socket) => {
  const target = active;
  if (!target || target.exited) {
    socket.destroy();
    return;
  }
  const upstream = connect(target.port, "127.0.0.1");
  target.sockets.add(socket);
  const done = () => {
    target.sockets.delete(socket);
    upstream.destroy();
  };
  socket.on("error", done);
  socket.on("close", done);
  upstream.on("error", () => socket.destroy());
  socket.pipe(upstream);
  upstream.pipe(socket);
});
front.listen(FRONT_PORT, () => {
  log(`front listening on :${FRONT_PORT}`);
});
async function main() {
  let wt = null;
  for (let i = 0;i < 120 && !wt; i++) {
    wt = currentWorktree();
    if (wt && existsSync(bundlePaths(wt).server))
      break;
    wt = null;
    await Bun.sleep(2000);
  }
  if (!wt) {
    console.error("[supervisor] no worktree appeared; giving up");
    process.exit(1);
  }
  await startAndActivate(wt);
  let lastWorktree = wt;
  setInterval(() => {
    if (shuttingDown)
      return;
    const now = currentWorktree();
    if (now && now !== lastWorktree) {
      lastWorktree = now;
      log(`bundle link flipped to ${now}; handing over`);
      handover(now);
    }
  }, POLL_MS);
}
function shutdown(signal) {
  if (shuttingDown)
    return;
  shuttingDown = true;
  log(`received ${signal}; shutting down`);
  if (active) {
    try {
      active.proc.kill("SIGTERM");
    } catch {}
  }
  front.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref?.();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
main();
