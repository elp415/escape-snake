const canvas = document.getElementById('gameCanvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const statusEl = document.getElementById('status')!;

const CELL_SIZE = 20;
const MAZE_WIDTH = 35;
const MAZE_HEIGHT = 25;
const BASE_SPEED = 100;

// Direction constants
const CARDINAL_DIRECTIONS = [
  { x: 0, y: -1 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 1, y: 0 }
] as const;

const MAZE_CARVE_DIRECTIONS = [
  { dx: 0, dy: -2 }, { dx: 0, dy: 2 }, { dx: -2, dy: 0 }, { dx: 2, dy: 0 }
] as const;

// Performance/timing constants
const COLLISION_COOLDOWN_MS = 500;
const PATH_UPDATE_INTERVAL_MS = 200;
const SNAKE_FOLLOW_DIST_SQ = 0.64;  // 0.8^2
const COLLISION_RADIUS_SQ = 0.49;   // 0.7^2

canvas.width = MAZE_WIDTH * CELL_SIZE;
canvas.height = MAZE_HEIGHT * CELL_SIZE;

type Direction = 'up' | 'down' | 'left' | 'right' | null;

interface Position {
  x: number;
  y: number;
}

let maze: number[][] = [];
let START: Position = { x: 1, y: 1 };
let START2: Position = { x: 1, y: MAZE_HEIGHT - 2 };

// Unified BFS search - O(n) using parent map instead of O(n²) path copying
interface BfsResult {
  path: Position[];      // Path from start to target (for pathfinding mode)
  farthest: Position;    // Farthest reachable position (for spawn finding mode)
  distance: number;      // Distance to farthest position
}

function bfsSearch(
  start: Position,
  target: Position | null,
  avoidPositions: Set<string> = new Set(),
  excludePositions: Position[] = []
): BfsResult {
  const parent = new Map<string, string>();
  const startKey = `${start.x},${start.y}`;
  parent.set(startKey, '');

  const queue: Position[] = [start];
  let queueIndex = 0;  // O(1) dequeue instead of shift()

  let farthest: Position = start;
  let maxDist = 0;

  const excludeSet = new Set(excludePositions.map(p => `${p.x},${p.y}`));

  while (queueIndex < queue.length) {
    const current = queue[queueIndex++];
    const currentKey = `${current.x},${current.y}`;

    // Found target - reconstruct path
    if (target && current.x === target.x && current.y === target.y) {
      const path: Position[] = [];
      let key = currentKey;
      while (parent.get(key) !== '') {
        const [x, y] = key.split(',').map(Number);
        path.unshift({ x, y });
        key = parent.get(key)!;
      }
      return { path, farthest: current, distance: path.length };
    }

    for (const dir of CARDINAL_DIRECTIONS) {
      const newX = current.x + dir.x;
      const newY = current.y + dir.y;
      const key = `${newX},${newY}`;

      if (
        newX >= 0 && newX < MAZE_WIDTH &&
        newY >= 0 && newY < MAZE_HEIGHT &&
        maze[newY][newX] === 0 &&
        !parent.has(key) &&
        !avoidPositions.has(key)
      ) {
        parent.set(key, currentKey);
        queue.push({ x: newX, y: newY });

        // Track farthest valid position for spawn mode
        const dist = queue.length;
        if (dist > maxDist && !excludeSet.has(key)) {
          maxDist = dist;
          farthest = { x: newX, y: newY };
        }
      }
    }
  }

  return { path: [], farthest, distance: maxDist };
}

function generateMaze(): number[][] {
  // Initialize maze with all walls
  const grid: number[][] = [];
  for (let y = 0; y < MAZE_HEIGHT; y++) {
    grid[y] = [];
    for (let x = 0; x < MAZE_WIDTH; x++) {
      grid[y][x] = 1;
    }
  }

  // Recursive backtracking maze generation
  function carve(x: number, y: number) {
    grid[y][x] = 0;

    // Shuffle directions
    const directions = [...MAZE_CARVE_DIRECTIONS];
    for (let i = directions.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [directions[i], directions[j]] = [directions[j], directions[i]];
    }

    for (const dir of directions) {
      const newX = x + dir.dx;
      const newY = y + dir.dy;

      if (
        newX > 0 &&
        newX < MAZE_WIDTH - 1 &&
        newY > 0 &&
        newY < MAZE_HEIGHT - 1 &&
        grid[newY][newX] === 1
      ) {
        // Carve wall between current and new cell
        grid[y + dir.dy / 2][x + dir.dx / 2] = 0;
        carve(newX, newY);
      }
    }
  }

  // Start carving from position (1, 1)
  carve(1, 1);

  // Add exactly 3 extra passages to create 4 total route options
  // Divide maze into 3 horizontal bands and remove one wall per band
  const NUM_EXTRA_PATHS = 3;
  const bandHeight = Math.floor(MAZE_HEIGHT / NUM_EXTRA_PATHS);

  for (let band = 0; band < NUM_EXTRA_PATHS; band++) {
    const minY = Math.max(2, band * bandHeight);
    const maxY = Math.min(MAZE_HEIGHT - 2, (band + 1) * bandHeight);

    // Find all candidate walls in this band
    const candidates: { x: number; y: number }[] = [];
    for (let y = minY; y < maxY; y++) {
      for (let x = 2; x < MAZE_WIDTH - 2; x++) {
        if (grid[y][x] === 1) {
          // Check horizontal wall (paths above and below)
          if (grid[y - 1][x] === 0 && grid[y + 1][x] === 0) {
            candidates.push({ x, y });
          }
          // Check vertical wall (paths left and right)
          else if (grid[y][x - 1] === 0 && grid[y][x + 1] === 0) {
            candidates.push({ x, y });
          }
        }
      }
    }

    // Remove one wall from this band (pick from middle of candidates for consistency)
    if (candidates.length > 0) {
      // Sort by position for determinism, then pick middle one
      candidates.sort((a, b) => a.y * MAZE_WIDTH + a.x - (b.y * MAZE_WIDTH + b.x));
      const wall = candidates[Math.floor(candidates.length / 2)];
      grid[wall.y][wall.x] = 0;
    }
  }

  // Set start and end positions
  START = { x: 1, y: 1 };

  // Find valid start position for player 2 (bottom-left area)
  for (let y = MAZE_HEIGHT - 2; y > 0; y--) {
    if (grid[y][1] === 0) {
      START2 = { x: 1, y };
      break;
    }
  }

  return grid;
}

class Player {
  x: number;
  y: number;
  speed: number;
  direction: Direction = null;
  targetX: number;
  targetY: number;
  color: string;
  name: string;
  bar: number = 50;
  maxBar: number = 100;

  constructor(x: number, y: number, color: string, name: string) {
    this.x = x;
    this.y = y;
    this.targetX = x;
    this.targetY = y;
    this.speed = 3.0;
    this.color = color;
    this.name = name;
    this.bar = 50;
  }

  setDirection(dir: Direction) {
    if (dir === null) {
      this.direction = null;
      return;
    }

    let newX = Math.round(this.x);
    let newY = Math.round(this.y);

    switch (dir) {
      case 'up': newY--; break;
      case 'down': newY++; break;
      case 'left': newX--; break;
      case 'right': newX++; break;
    }

    if (this.canMoveTo(newX, newY)) {
      this.direction = dir;
      this.targetX = newX;
      this.targetY = newY;
    }
  }

  canMoveTo(x: number, y: number): boolean {
    if (x < 0 || x >= MAZE_WIDTH || y < 0 || y >= MAZE_HEIGHT) return false;
    return maze[y][x] === 0;
  }

  update(deltaTime: number) {
    if (this.direction === null) return;

    const moveAmount = (this.speed * deltaTime) / BASE_SPEED;

    switch (this.direction) {
      case 'up':
        this.y -= moveAmount;
        if (this.y <= this.targetY) {
          this.y = this.targetY;
          this.direction = null;
        }
        break;
      case 'down':
        this.y += moveAmount;
        if (this.y >= this.targetY) {
          this.y = this.targetY;
          this.direction = null;
        }
        break;
      case 'left':
        this.x -= moveAmount;
        if (this.x <= this.targetX) {
          this.x = this.targetX;
          this.direction = null;
        }
        break;
      case 'right':
        this.x += moveAmount;
        if (this.x >= this.targetX) {
          this.x = this.targetX;
          this.direction = null;
        }
        break;
    }
  }

  draw() {
    const centerX = this.x * CELL_SIZE + CELL_SIZE / 2;
    const centerY = this.y * CELL_SIZE + CELL_SIZE / 2;

    // Draw player
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(centerX, centerY, CELL_SIZE / 2 - 4, 0, Math.PI * 2);
    ctx.fill();

    // Eyes
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(centerX - 4, centerY - 2, 2, 0, Math.PI * 2);
    ctx.arc(centerX + 4, centerY - 2, 2, 0, Math.PI * 2);
    ctx.fill();

    // Draw bar above player
    const barWidth = CELL_SIZE;
    const barHeight = 4;
    const barX = centerX - barWidth / 2;
    const barY = centerY - CELL_SIZE / 2 - 8;

    // Bar background
    ctx.fillStyle = '#333';
    ctx.fillRect(barX, barY, barWidth, barHeight);

    // Bar fill
    const fillWidth = Math.max(0, (this.bar / this.maxBar) * barWidth);
    ctx.fillStyle = this.bar > 25 ? '#2ecc71' : '#e74c3c';
    ctx.fillRect(barX, barY, fillWidth, barHeight);

    // Bar border
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.strokeRect(barX, barY, barWidth, barHeight);
  }

  addBar(amount: number) {
    this.bar = Math.min(this.maxBar, Math.max(0, this.bar + amount));
  }
}

class Snake {
  segments: Position[] = [];
  speed: number;
  direction: Direction = null;
  targetX: number;
  targetY: number;
  pathToPlayer: Position[] = [];
  pathUpdateTimer: number = 0;
  type: 'plus' | 'minus';

  constructor(x: number, y: number, type: 'plus' | 'minus', length: number = 5) {
    // Find valid starting positions for all segments
    this.segments.push({ x, y });
    for (let i = 1; i < length; i++) {
      this.segments.push({ x, y });
    }
    this.targetX = x;
    this.targetY = y;
    this.speed = 0.7;
    this.type = type;
  }

  get head(): Position {
    return this.segments[0];
  }

  findPathToTarget(target: Position, avoidPositions: Set<string> = new Set()): Position[] {
    const start = { x: Math.round(this.head.x), y: Math.round(this.head.y) };
    return bfsSearch(start, target, avoidPositions).path;
  }

  findFleeTarget(players: Position[], avoidPositions: Set<string> = new Set()): Position {
    // BFS from each player to compute distances, then pick the cell
    // that maximizes min distance to any player
    const distMaps: Map<string, number>[] = [];
    for (const player of players) {
      const distMap = new Map<string, number>();
      const queue: Position[] = [player];
      let idx = 0;
      distMap.set(`${player.x},${player.y}`, 0);
      while (idx < queue.length) {
        const cur = queue[idx++];
        const curDist = distMap.get(`${cur.x},${cur.y}`)!;
        for (const dir of CARDINAL_DIRECTIONS) {
          const nx = cur.x + dir.x;
          const ny = cur.y + dir.y;
          const key = `${nx},${ny}`;
          if (nx >= 0 && nx < MAZE_WIDTH && ny >= 0 && ny < MAZE_HEIGHT &&
              maze[ny][nx] === 0 && !distMap.has(key) && !avoidPositions.has(key)) {
            distMap.set(key, curDist + 1);
            queue.push({ x: nx, y: ny });
          }
        }
      }
      distMaps.push(distMap);
    }

    let best: Position = { x: Math.round(this.head.x), y: Math.round(this.head.y) };
    let bestMinDist = 0;
    const firstMap = distMaps[0];
    for (const [key, d1] of firstMap) {
      let minDist = d1;
      for (let i = 1; i < distMaps.length; i++) {
        minDist = Math.min(minDist, distMaps[i].get(key) ?? 0);
      }
      if (minDist > bestMinDist) {
        bestMinDist = minDist;
        const [x, y] = key.split(',').map(Number);
        best = { x, y };
      }
    }
    return best;
  }

  update(deltaTime: number, target: Position, avoidPositions: Set<string> = new Set()) {
    this.pathUpdateTimer += deltaTime;

    if (this.pathUpdateTimer >= PATH_UPDATE_INTERVAL_MS || this.pathToPlayer.length === 0) {
      this.pathToPlayer = this.findPathToTarget(target, avoidPositions);
      this.pathUpdateTimer = 0;
    }

    if (this.direction === null) {
      let nextPos: Position | null = null;

      if (this.pathToPlayer.length > 0) {
        nextPos = this.pathToPlayer[0];
      } else {
        // Wander randomly when no flee path (e.g. already at optimal spot)
        const headX = Math.round(this.head.x);
        const headY = Math.round(this.head.y);
        const neighbors: Position[] = [];
        for (const dir of CARDINAL_DIRECTIONS) {
          const nx = headX + dir.x;
          const ny = headY + dir.y;
          if (nx >= 0 && nx < MAZE_WIDTH && ny >= 0 && ny < MAZE_HEIGHT &&
              maze[ny][nx] === 0 && !avoidPositions.has(`${nx},${ny}`)) {
            neighbors.push({ x: nx, y: ny });
          }
        }
        if (neighbors.length > 0) {
          nextPos = neighbors[Math.floor(Math.random() * neighbors.length)];
        }
      }

      if (nextPos) {
        const headX = Math.round(this.head.x);
        const headY = Math.round(this.head.y);

        if (nextPos.x < headX) this.direction = 'left';
        else if (nextPos.x > headX) this.direction = 'right';
        else if (nextPos.y < headY) this.direction = 'up';
        else if (nextPos.y > headY) this.direction = 'down';

        if (this.direction) {
          this.targetX = nextPos.x;
          this.targetY = nextPos.y;
          if (this.pathToPlayer.length > 0) this.pathToPlayer.shift();
        }
      }
    }

    if (this.direction === null) return;

    const moveAmount = (this.speed * deltaTime) / BASE_SPEED;
    let reachedTarget = false;

    const newHead = { ...this.head };

    switch (this.direction) {
      case 'up':
        newHead.y -= moveAmount;
        if (newHead.y <= this.targetY) {
          newHead.y = this.targetY;
          reachedTarget = true;
        }
        break;
      case 'down':
        newHead.y += moveAmount;
        if (newHead.y >= this.targetY) {
          newHead.y = this.targetY;
          reachedTarget = true;
        }
        break;
      case 'left':
        newHead.x -= moveAmount;
        if (newHead.x <= this.targetX) {
          newHead.x = this.targetX;
          reachedTarget = true;
        }
        break;
      case 'right':
        newHead.x += moveAmount;
        if (newHead.x >= this.targetX) {
          newHead.x = this.targetX;
          reachedTarget = true;
        }
        break;
    }

    // Move segments - use squared distance comparison to avoid sqrt when not needed
    for (let i = this.segments.length - 1; i > 0; i--) {
      const prev = this.segments[i - 1];
      const curr = this.segments[i];
      const dx = prev.x - curr.x;
      const dy = prev.y - curr.y;
      const distSq = dx * dx + dy * dy;

      if (distSq > SNAKE_FOLLOW_DIST_SQ) {
        const dist = Math.sqrt(distSq);
        curr.x += (dx / dist) * moveAmount;
        curr.y += (dy / dist) * moveAmount;
      }
    }

    this.segments[0] = newHead;

    if (reachedTarget) {
      this.direction = null;
    }
  }

  draw() {
    const headColor = this.type === 'plus' ? '#27ae60' : '#e74c3c';
    const bodyColor = this.type === 'plus' ? '#2ecc71' : '#c0392b';

    // Draw segments
    for (let i = this.segments.length - 1; i >= 0; i--) {
      const seg = this.segments[i];
      const size = i === 0 ? CELL_SIZE - 4 : CELL_SIZE - 8;
      const color = i === 0 ? headColor : bodyColor;

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(
        seg.x * CELL_SIZE + CELL_SIZE / 2,
        seg.y * CELL_SIZE + CELL_SIZE / 2,
        size / 2,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    // Draw +/- symbol on head
    const head = this.head;
    const centerX = head.x * CELL_SIZE + CELL_SIZE / 2;
    const centerY = head.y * CELL_SIZE + CELL_SIZE / 2;

    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    // Horizontal line (for both + and -)
    ctx.moveTo(centerX - 5, centerY);
    ctx.lineTo(centerX + 5, centerY);
    if (this.type === 'plus') {
      // Vertical line (only for +)
      ctx.moveTo(centerX, centerY - 5);
      ctx.lineTo(centerX, centerY + 5);
    }
    ctx.stroke();
  }
}

function findSpawnFarFromPlayers(excludePositions: Position[] = []): Position {
  // BFS from both player starts, tracking distances
  const distFromP1 = new Map<string, number>();
  const distFromP2 = new Map<string, number>();

  function bfsDistances(start: Position, distMap: Map<string, number>) {
    const queue: Position[] = [start];
    let idx = 0;
    distMap.set(`${start.x},${start.y}`, 0);
    while (idx < queue.length) {
      const cur = queue[idx++];
      const curDist = distMap.get(`${cur.x},${cur.y}`)!;
      for (const dir of CARDINAL_DIRECTIONS) {
        const nx = cur.x + dir.x;
        const ny = cur.y + dir.y;
        const key = `${nx},${ny}`;
        if (nx >= 0 && nx < MAZE_WIDTH && ny >= 0 && ny < MAZE_HEIGHT &&
            maze[ny][nx] === 0 && !distMap.has(key)) {
          distMap.set(key, curDist + 1);
          queue.push({ x: nx, y: ny });
        }
      }
    }
  }

  bfsDistances(START, distFromP1);
  bfsDistances(START2, distFromP2);

  const excludeSet = new Set(excludePositions.map(p => `${p.x},${p.y}`));

  // Pick position that maximizes min distance to either player
  let best: Position = { x: MAZE_WIDTH - 2, y: MAZE_HEIGHT - 2 };
  let bestMinDist = 0;

  for (const [key, d1] of distFromP1) {
    if (excludeSet.has(key)) continue;
    const d2 = distFromP2.get(key) ?? 0;
    const minDist = Math.min(d1, d2);
    if (minDist > bestMinDist) {
      bestMinDist = minDist;
      const [x, y] = key.split(',').map(Number);
      best = { x, y };
    }
  }

  return best;
}

function findSnakeSpawn(): Position {
  return findSpawnFarFromPlayers([START, START2]);
}

function findSecondSnakeSpawn(firstSnakePos: Position): Position {
  return findSpawnFarFromPlayers([START, START2, firstSnakePos]);
}

class Game {
  player1: Player;
  player2: Player;
  snake1: Snake;  // Plus snake (green) - adds health
  snake2: Snake;  // Minus snake (red) - drains health
  gameState: 'playing' | 'question' = 'playing';
  keysHeld: Set<string> = new Set();
  lastTime: number = 0;
  survivalTime: number = 0;
  touchCooldown: Map<string, number> = new Map();  // Prevent instant repeated hits
  level: number = 1;
  loser: string = '';
  questionA: number = 0;
  questionB: number = 0;
  questionAnswer: string = '';
  questionWrong: boolean = false;

  constructor() {
    // Initialize with dummy values - will be set by initializeGame()
    this.player1 = null!;
    this.player2 = null!;
    this.snake1 = null!;
    this.snake2 = null!;
    this.initializeGame();
    this.setupControls();
  }

  initializeGame() {
    maze = generateMaze();
    this.player1 = new Player(START.x, START.y, '#3498db', 'P1');
    this.player2 = new Player(START2.x, START2.y, '#9b59b6', 'P2');
    const snake1Spawn = findSnakeSpawn();
    this.snake1 = new Snake(snake1Spawn.x, snake1Spawn.y, 'plus');
    const snake2Spawn = findSecondSnakeSpawn(snake1Spawn);
    this.snake2 = new Snake(snake2Spawn.x, snake2Spawn.y, 'minus');
  }

  setupControls() {
    window.addEventListener('keydown', (e) => {
      // Prevent arrow keys from scrolling the page
      if (e.key.startsWith('Arrow')) {
        e.preventDefault();
      }

      if (this.gameState === 'question') {
        if (e.key >= '0' && e.key <= '9') {
          this.questionAnswer += e.key;
          this.questionWrong = false;
        } else if (e.key === 'Backspace') {
          this.questionAnswer = this.questionAnswer.slice(0, -1);
          this.questionWrong = false;
        } else if (e.key === 'Enter' && this.questionAnswer.length > 0) {
          if (parseInt(this.questionAnswer) === this.questionA * this.questionB) {
            this.nextLevel();
          } else {
            this.questionWrong = true;
            this.questionAnswer = '';
          }
        }
        return;
      }

      this.keysHeld.add(e.key);

      if (e.key.toLowerCase() === 'r') this.restart();
    });

    window.addEventListener('keyup', (e) => {
      this.keysHeld.delete(e.key);
    });
  }

  handleInput() {
    // Player 1 - Arrow keys (frozen if bar is full)
    if (this.player1.direction === null) {
      if (this.keysHeld.has('ArrowUp')) this.player1.setDirection('up');
      else if (this.keysHeld.has('ArrowDown')) this.player1.setDirection('down');
      else if (this.keysHeld.has('ArrowLeft')) this.player1.setDirection('left');
      else if (this.keysHeld.has('ArrowRight')) this.player1.setDirection('right');
    }

    // Player 2 - WASD (frozen if bar is full)
    if (this.player2.direction === null) {
      if (this.keysHeld.has('w') || this.keysHeld.has('W')) this.player2.setDirection('up');
      else if (this.keysHeld.has('s') || this.keysHeld.has('S')) this.player2.setDirection('down');
      else if (this.keysHeld.has('a') || this.keysHeld.has('A')) this.player2.setDirection('left');
      else if (this.keysHeld.has('d') || this.keysHeld.has('D')) this.player2.setDirection('right');
    }
  }

  checkCollisions() {
    // Check if either player's bar is depleted
    if (this.player1.bar <= 0) {
      this.showQuestion('P1');
      return;
    }
    if (this.player2.bar <= 0) {
      this.showQuestion('P2');
      return;
    }

    // Check snake collisions with players - use squared distance to avoid sqrt
    for (const snake of [this.snake1, this.snake2]) {
      for (const player of [this.player1, this.player2]) {
        const dx = player.x - snake.head.x;
        const dy = player.y - snake.head.y;
        const distSq = dx * dx + dy * dy;

        const cooldownKey = `${player.name}-${snake.type}`;
        const lastTouch = this.touchCooldown.get(cooldownKey) || 0;
        const now = performance.now();

        if (distSq < COLLISION_RADIUS_SQ && now - lastTouch > COLLISION_COOLDOWN_MS) {
          if (snake.type === 'plus') {
            player.addBar(20);  // Green snake adds 20 health
          } else {
            player.addBar(-5);  // Red snake takes 5 health
          }
          this.touchCooldown.set(cooldownKey, now);
        }
      }
    }
  }

  drawMaze() {
    for (let y = 0; y < MAZE_HEIGHT; y++) {
      for (let x = 0; x < MAZE_WIDTH; x++) {
        if (maze[y][x] === 1) {
          ctx.fillStyle = '#2c3e50';
          ctx.fillRect(x * CELL_SIZE, y * CELL_SIZE, CELL_SIZE, CELL_SIZE);
        } else {
          ctx.fillStyle = '#34495e';
          ctx.fillRect(x * CELL_SIZE, y * CELL_SIZE, CELL_SIZE, CELL_SIZE);
        }
      }
    }
  }

  update(timestamp: number) {
    const deltaTime = timestamp - this.lastTime;
    this.lastTime = timestamp;

    if (this.gameState === 'playing') {
      this.survivalTime += deltaTime;
      this.handleInput();
      this.player1.update(deltaTime);
      this.player2.update(deltaTime);

      // Get positions of each snake to avoid
      const snake1Positions = new Set(this.snake1.segments.map(s => `${Math.round(s.x)},${Math.round(s.y)}`));
      const snake2Positions = new Set(this.snake2.segments.map(s => `${Math.round(s.x)},${Math.round(s.y)}`));

      // Snake 1 (green/plus) flees from both players, avoids snake 2
      const fleeTarget = this.snake1.findFleeTarget([
        { x: Math.round(this.player1.x), y: Math.round(this.player1.y) },
        { x: Math.round(this.player2.x), y: Math.round(this.player2.y) }
      ], snake2Positions);
      this.snake1.update(deltaTime, fleeTarget, snake2Positions);

      // Snake 2 chases the closest player, avoids snake 1
      const dist1_s2 = Math.abs(this.player1.x - this.snake2.head.x) + Math.abs(this.player1.y - this.snake2.head.y);
      const dist2_s2 = Math.abs(this.player2.x - this.snake2.head.x) + Math.abs(this.player2.y - this.snake2.head.y);
      const target2 = dist1_s2 < dist2_s2
        ? { x: Math.round(this.player1.x), y: Math.round(this.player1.y) }
        : { x: Math.round(this.player2.x), y: Math.round(this.player2.y) };
      this.snake2.update(deltaTime, target2, snake1Positions);

      this.checkCollisions();
    }

    this.draw();

    if (this.gameState === 'question') {
      statusEl.textContent = `${this.loser === 'P1' ? 'Player 1' : 'Player 2'} must answer to continue!`;
      statusEl.style.color = '#e74c3c';
    } else {
      const seconds = Math.floor(this.survivalTime / 1000);
      statusEl.textContent = `Level ${this.level} | P1: Arrows | P2: WASD | Green +20 HP | Red -5 HP | Time: ${seconds}s`;
      statusEl.style.color = '#eee';
    }

    requestAnimationFrame((t) => this.update(t));
  }

  draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    this.drawMaze();
    this.snake1.draw();
    this.snake2.draw();
    this.player1.draw();
    this.player2.draw();

    // Draw question screen
    if (this.gameState === 'question') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.textAlign = 'center';

      const winner = this.loser === 'P1' ? 'Player 2' : 'Player 1';
      const winnerColor = this.loser === 'P1' ? '#9b59b6' : '#3498db';
      const loserName = this.loser === 'P1' ? 'Player 1' : 'Player 2';

      ctx.fillStyle = winnerColor;
      ctx.font = 'bold 36px Arial';
      ctx.fillText(`${winner} Wins!`, canvas.width / 2, canvas.height / 2 - 80);

      ctx.fillStyle = '#fff';
      ctx.font = '22px Arial';
      ctx.fillText(`${loserName}, answer to unlock Level ${this.level + 1}:`, canvas.width / 2, canvas.height / 2 - 30);

      ctx.font = 'bold 40px Arial';
      ctx.fillText(`${this.questionA} x ${this.questionB} = ?`, canvas.width / 2, canvas.height / 2 + 20);

      // Draw answer box
      const boxWidth = 120;
      const boxHeight = 50;
      const boxX = canvas.width / 2 - boxWidth / 2;
      const boxY = canvas.height / 2 + 40;
      ctx.fillStyle = '#2c3e50';
      ctx.fillRect(boxX, boxY, boxWidth, boxHeight);
      ctx.strokeStyle = this.questionWrong ? '#e74c3c' : '#fff';
      ctx.lineWidth = 2;
      ctx.strokeRect(boxX, boxY, boxWidth, boxHeight);

      ctx.fillStyle = '#fff';
      ctx.font = 'bold 30px Arial';
      ctx.fillText(this.questionAnswer || '_', canvas.width / 2, boxY + 35);

      if (this.questionWrong) {
        ctx.fillStyle = '#e74c3c';
        ctx.font = '18px Arial';
        ctx.fillText('Wrong! Try again.', canvas.width / 2, boxY + 75);
      }

      ctx.fillStyle = '#888';
      ctx.font = '16px Arial';
      ctx.fillText('Type your answer and press Enter', canvas.width / 2, boxY + (this.questionWrong ? 100 : 75));

      ctx.textAlign = 'left';
    }
  }

  showQuestion(loser: string) {
    this.gameState = 'question';
    this.loser = loser;
    this.questionA = Math.floor(Math.random() * 5) + 1;
    this.questionB = Math.floor(Math.random() * 5) + 1;
    this.questionAnswer = '';
    this.questionWrong = false;
  }

  nextLevel() {
    this.level++;
    this.survivalTime = 0;
    this.touchCooldown.clear();
    this.initializeGame();
    this.gameState = 'playing';
  }

  restart() {
    this.level = 1;
    this.survivalTime = 0;
    this.touchCooldown.clear();
    this.initializeGame();
    this.gameState = 'playing';
  }

  start() {
    this.lastTime = performance.now();
    requestAnimationFrame((t) => this.update(t));
  }
}

const game = new Game();
game.start();
