// Local addition, not part of Google's game: a panel that lays out saved solutions.
// Blocks go in through the game's own drop code, and the game's own physics decides the result.

const RAD = Math.PI / 180;
const TYPES = {
  spring: {key: 'USER_OBJECT_TYPE_SPRING', drawer: '.js-drawer-spring', data: 'springs'},
  belt: {key: 'USER_OBJECT_TYPE_BELT', drawer: '.js-drawer-belt', data: 'conveyorBelts'},
};
const BOARD = {width: 1600, height: 900};
const SETS = {min: 'Fewest blocks', easy: 'Easier', trick: 'Trickshot', speed: 'Max score'};

const CSS = `
#solutions { position: fixed; left: 0; right: 0; bottom: 8px; margin: 0 auto; width: fit-content; z-index: 5000;
  display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 6px 10px;
  max-width: calc(100vw - 48px); box-sizing: border-box; padding: 5px 10px; border-radius: 12px;
  background: #fff; color: #333; font: 14px/1.2 Roboto, sans-serif; box-shadow: 0 2px 12px rgba(0,0,0,.3); }
#solutions .levels, #solutions .sets { display: flex; gap: 4px; }
.solution-trail { position: absolute; left: 0; top: 0; overflow: visible; pointer-events: none; z-index: 90; }
.solution-trail polyline { fill: none; stroke: #fff; stroke-opacity: .85; stroke-width: 5; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1 13; }
#solutions button { font: inherit; color: inherit; cursor: pointer; border: 1px solid #bbb; background: #fff;
  border-radius: 8px; padding: 6px 10px; }
#solutions button:hover { background: #eef4ff; }
#solutions button:focus-visible { outline: 3px solid #1a73e8; outline-offset: 1px; }
#solutions .levels button { min-width: 32px; padding: 6px 4px; }
#solutions button[aria-pressed=true] { background: #1967d2; border-color: #1967d2; color: #fff; }
#solutions [hidden] { display: none; }
#solutions .status { min-width: 130px; }
`;

export function install(game, solutions) {
  let mode = 'watch';  // 'watch' one level, 'all' levels in order, or 'manual' play
  let set = 'min';
  let timers = [];

  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const cancel = () => { timers.forEach(clearTimeout); timers = []; };
  const current = () => solutions[game.level % solutions.length];
  const activeSet = () => (current()[set] ? set : 'min');
  const blocksFor = (s) => s[set] || s.min;

  // ---- panel
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  const panel = document.createElement('div');
  panel.id = 'solutions';
  panel.innerHTML = `<div class="levels" role="group" aria-label="Level"></div>
    <div class="sets" role="group" aria-label="Solution type"></div>
    <button data-do="watch">Drop again</button>
    <button data-do="all">Play all 10</button>
    <button data-do="manual">Try it myself</button>
    <span class="status" role="status"></span>`;
  document.body.append(panel);
  const button = (name) => panel.querySelector(`[data-do=${name}]`);
  const status = (text) => { panel.querySelector('.status').textContent = text; };
  const levelButtons = solutions.map((s, i) => {
    const b = document.createElement('button');
    b.textContent = s.level;
    b.setAttribute('aria-label', `Level ${s.level}`);
    b.addEventListener('click', () => { if (mode === 'all') mode = 'watch'; go(i); });
    panel.querySelector('.levels').append(b);
    return b;
  });
  const setButtons = Object.keys(SETS).map((key) => {
    const b = document.createElement('button');
    b.textContent = SETS[key];
    b.dataset.set = key;
    b.addEventListener('click', () => { set = key; mode = 'watch'; go(game.level); });
    panel.querySelector('.sets').append(b);
    return b;
  });
  const render = () => {
    levelButtons.forEach((b, i) => b.setAttribute('aria-pressed', i === game.level));
    setButtons.forEach((b) => {
      b.hidden = !current()[b.dataset.set];
      b.setAttribute('aria-pressed', mode !== 'manual' && b.dataset.set === activeSet());
    });
    button('watch').hidden = mode === 'manual';
    button('manual').setAttribute('aria-pressed', mode === 'manual');
    button('all').setAttribute('aria-pressed', mode === 'all');
  };

  // ---- placing blocks
  function place(block) {
    const type = TYPES[block.t];
    const level = game.currentLevel_;
    const el = game.drawer.$elem.find(`${type.drawer} .js-draggable`).last();
    if (!el.length) throw new Error(`no ${block.t} left in the drawer`);

    // Board position to the mouse position the game expects (inverse of getMouseWorldVector).
    const v = game.getViewport();
    const at = {
      x: v.sceneOffset.left + (v.viewportWidth - BOARD.width * v.scale) / 2 + block.x * v.scale,
      y: v.sceneOffset.top + (v.viewportHeight - BOARD.height * v.scale) / 2 + block.y * v.scale,
    };
    let refused = false;
    game.drawer.onDrag(el);
    level.onUserObjectDropped_(level.levelData_[type.data][0], type.key, at, (err) => { refused = err; });
    if (refused) {
      game.drawer.onDropError(el);
      throw new Error(`the game refused a ${block.t}`);
    }
    game.drawer.onDropSuccess(el);

    const placed = level.userObjects_[level.userObjects_.length - 1];
    if (block.dir === -1) placed.onTapEnd();  // a tap flips the belt
    // Undo window-scaling rounding, so long trickshots replay exactly.
    const pos = placed.body_.GetPosition().Copy();
    pos.x = block.x / 30;
    pos.y = block.y / 30;
    placed.body_.SetPositionAndAngle(pos, (block.a || 0) * RAD);
    placed.hasRendered_ = false;
  }

  function placeAll(blocks) {
    try {
      blocks.forEach(place);
      return true;
    } catch (e) {
      status(`Could not place it: ${e.message}`);
      return false;
    }
  }

  function demo() {
    const blocks = blocksFor(current());
    const drop = () => game.currentLevel_.dropper_.onDropClick();
    const count = `${blocks.length} block${blocks.length > 1 ? 's' : ''}`;
    status(activeSet() === 'trick' ? `${count}, ${current().trickHits} hits` : count);
    if (activeSet() === 'speed') {  // the clock is running, so no pauses
      if (placeAll(blocks)) drop();
      return;
    }
    later(() => { if (placeAll(blocks)) later(drop, 900); }, 600);
  }

  // Dotted trail behind the present, for trickshots.
  function trail(level) {
    document.querySelectorAll('.solution-trail').forEach((el) => el.remove());
    if (mode === 'manual' || activeSet() !== 'trick') return;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'solution-trail');
    svg.setAttribute('width', BOARD.width);
    svg.setAttribute('height', BOARD.height);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    svg.append(line);
    level.elem.append(svg);
    let points = [];
    let ball = null;
    const onFrame = level.onFrame;
    level.onFrame = function(delta) {
      onFrame.call(level, delta);
      if (!level.ball_) return;
      if (level.ball_ !== ball) { ball = level.ball_; points = []; }
      const p = ball.position();
      points.push(`${p.x.toFixed(1)},${p.y.toFixed(1)}`);
      line.setAttribute('points', points.join(' '));
    };
  }

  // ---- hooks into the running game
  const loadLevel = game.loadLevel_;
  game.loadLevel_ = function(...args) {
    cancel();
    loadLevel.apply(game, args);
    render();
    trail(game.currentLevel_);
    if (mode === 'manual') status('Your turn');
    else demo();
  };

  const completed = game.onLevelCompleted;
  game.onLevelCompleted = function(score) {
    const n = current().level;
    const last = game.level === solutions.length - 1;
    console.info(`solutions: level ${n} WON (${mode}, ${activeSet()}) ${score} points`);
    if (mode === 'manual' || (mode === 'all' && !last && set !== 'speed')) {
      status(`Level ${n} solved`);
      completed(score);
      return;
    }
    window.santaApp.fire('sound-trigger', 'pd_ball_finish');
    if (mode === 'all') {
      game.scoreboard.addScore(score);
      if (!last) {  // max score run: skip the level animation, which would hide the drop
        status(`Level ${n}: ${score} points`);
        later(() => game.loadNextLevel_(), 700);
        return;
      }
      status(`All 10 solved: ${game.scoreboard.score} points`);
      mode = 'watch';
      render();
      return;
    }
    status(`Solved: ${score} points`);  // stay on this level
  };

  function go(index) {
    game.level = index;
    game.paused = false;
    game.scoreboard.setLevel(index);
    game.loadLevel_(false);
    game.scoreboard.restart();
    game.unfreezeGame();
  }

  button('watch').addEventListener('click', () => go(game.level));
  button('all').addEventListener('click', () => { mode = 'all'; game.scoreboard.reset(); go(0); });
  button('manual').addEventListener('click', () => {
    mode = mode === 'manual' ? 'watch' : 'manual';
    go(game.level);
  });
}
