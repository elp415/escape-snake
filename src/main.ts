const canvas = document.getElementById('gameCanvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const statusEl = document.getElementById('status')!;

const CELL_SIZE = 20;
const MAZE_WIDTH = 35;
const MAZE_HEIGHT = 25;
const BASE_SPEED = 100;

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

    const directions = [
      { dx: 0, dy: -2 },
      { dx: 0, dy: 2 },
      { dx: -2, dy: 0 },
      { dx: 2, dy: 0 },
    ];

    // Shuffle directions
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
    const end = target;

    // BFS pathfinding
    const queue: { pos: Position; path: Position[] }[] = [{ pos: start, path: [] }];
    const visited = new Set<string>();
    visited.add(`${start.x},${start.y}`);

    while (queue.length > 0) {
      const current = queue.shift()!;

      if (current.pos.x === end.x && current.pos.y === end.y) {
        return current.path;
      }

      const directions = [
        { x: 0, y: -1 },
        { x: 0, y: 1 },
        { x: -1, y: 0 },
        { x: 1, y: 0 },
      ];

      for (const dir of directions) {
        const newX = current.pos.x + dir.x;
        const newY = current.pos.y + dir.y;
        const key = `${newX},${newY}`;

        if (
          newX >= 0 &&
          newX < MAZE_WIDTH &&
          newY >= 0 &&
          newY < MAZE_HEIGHT &&
          maze[newY][newX] === 0 &&
          !visited.has(key) &&
          !avoidPositions.has(key)
        ) {
          visited.add(key);
          queue.push({
            pos: { x: newX, y: newY },
            path: [...current.path, { x: newX, y: newY }],
          });
        }
      }
    }

    return [];
  }

  update(deltaTime: number, target: Position, avoidPositions: Set<string> = new Set()) {
    this.pathUpdateTimer += deltaTime;

    // Update path every 200ms
    if (this.pathUpdateTimer >= 200 || this.pathToPlayer.length === 0) {
      this.pathToPlayer = this.findPathToTarget(target, avoidPositions);
      this.pathUpdateTimer = 0;
    }

    if (this.direction === null && this.pathToPlayer.length > 0) {
      const nextPos = this.pathToPlayer[0];
      const headX = Math.round(this.head.x);
      const headY = Math.round(this.head.y);

      if (nextPos.x < headX) this.direction = 'left';
      else if (nextPos.x > headX) this.direction = 'right';
      else if (nextPos.y < headY) this.direction = 'up';
      else if (nextPos.y > headY) this.direction = 'down';

      if (this.direction) {
        this.targetX = nextPos.x;
        this.targetY = nextPos.y;
        this.pathToPlayer.shift();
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

    // Move segments
    for (let i = this.segments.length - 1; i > 0; i--) {
      const prev = this.segments[i - 1];
      const curr = this.segments[i];
      const dx = prev.x - curr.x;
      const dy = prev.y - curr.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist > 0.8) {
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

function findSnakeSpawn(): Position {
  // Use BFS to find all reachable positions and their distances from start
  const distances = new Map<string, number>();
  const queue: { pos: Position; dist: number }[] = [{ pos: START, dist: 0 }];
  distances.set(`${START.x},${START.y}`, 0);

  while (queue.length > 0) {
    const current = queue.shift()!;
    const directions = [
      { x: 0, y: -1 },
      { x: 0, y: 1 },
      { x: -1, y: 0 },
      { x: 1, y: 0 },
    ];

    for (const dir of directions) {
      const newX = current.pos.x + dir.x;
      const newY = current.pos.y + dir.y;
      const key = `${newX},${newY}`;

      if (
        newX >= 0 &&
        newX < MAZE_WIDTH &&
        newY >= 0 &&
        newY < MAZE_HEIGHT &&
        maze[newY][newX] === 0 &&
        !distances.has(key)
      ) {
        distances.set(key, current.dist + 1);
        queue.push({ pos: { x: newX, y: newY }, dist: current.dist + 1 });
      }
    }
  }

  // Find the position with maximum distance from start
  let maxDist = 0;
  let farthestPos: Position = { x: MAZE_WIDTH - 2, y: MAZE_HEIGHT - 2 };

  for (const [key, dist] of distances) {
    if (dist > maxDist) {
      const [x, y] = key.split(',').map(Number);
      // Don't spawn at player starts
      if (!(x === START.x && y === START.y) &&
          !(x === START2.x && y === START2.y)) {
        maxDist = dist;
        farthestPos = { x, y };
      }
    }
  }

  return farthestPos;
}

function findSecondSnakeSpawn(firstSnakePos: Position): Position {
  // Find a position far from both players and the first snake
  const distances = new Map<string, number>();
  const queue: { pos: Position; dist: number }[] = [{ pos: START2, dist: 0 }];
  distances.set(`${START2.x},${START2.y}`, 0);

  while (queue.length > 0) {
    const current = queue.shift()!;
    const directions = [
      { x: 0, y: -1 },
      { x: 0, y: 1 },
      { x: -1, y: 0 },
      { x: 1, y: 0 },
    ];

    for (const dir of directions) {
      const newX = current.pos.x + dir.x;
      const newY = current.pos.y + dir.y;
      const key = `${newX},${newY}`;

      if (
        newX >= 0 &&
        newX < MAZE_WIDTH &&
        newY >= 0 &&
        newY < MAZE_HEIGHT &&
        maze[newY][newX] === 0 &&
        !distances.has(key)
      ) {
        distances.set(key, current.dist + 1);
        queue.push({ pos: { x: newX, y: newY }, dist: current.dist + 1 });
      }
    }
  }

  let maxDist = 0;
  let farthestPos: Position = { x: MAZE_WIDTH - 2, y: 1 };

  for (const [key, dist] of distances) {
    if (dist > maxDist) {
      const [x, y] = key.split(',').map(Number);
      // Don't spawn at player starts or first snake position
      if (!(x === START.x && y === START.y) &&
          !(x === START2.x && y === START2.y) &&
          !(x === firstSnakePos.x && y === firstSnakePos.y)) {
        maxDist = dist;
        farthestPos = { x, y };
      }
    }
  }

  return farthestPos;
}

class Game {
  player1: Player;
  player2: Player;
  snake1: Snake;  // Plus snake (green) - adds health
  snake2: Snake;  // Minus snake (red) - drains health
  gameState: 'playing' | 'lost' = 'playing';
  keysHeld: Set<string> = new Set();
  lastTime: number = 0;
  survivalTime: number = 0;
  touchCooldown: Map<string, number> = new Map();  // Prevent instant repeated hits

  constructor() {
    maze = generateMaze();
    this.player1 = new Player(START.x, START.y, '#3498db', 'P1');
    this.player2 = new Player(START2.x, START2.y, '#9b59b6', 'P2');
    const snake1Spawn = findSnakeSpawn();
    this.snake1 = new Snake(snake1Spawn.x, snake1Spawn.y, 'plus');
    const snake2Spawn = findSecondSnakeSpawn(snake1Spawn);
    this.snake2 = new Snake(snake2Spawn.x, snake2Spawn.y, 'minus');
    this.setupControls();
  }

  setupControls() {
    window.addEventListener('keydown', (e) => {
      // Prevent arrow keys from scrolling the page
      if (e.key.startsWith('Arrow')) {
        e.preventDefault();
      }

      this.keysHeld.add(e.key);

      if (e.key.toLowerCase() === 'r') this.restart();
    });

    window.addEventListener('keyup', (e) => {
      this.keysHeld.delete(e.key);
    });
  }

  handleInput() {
    // Player 1 - Arrow keys
    if (this.player1.direction === null) {
      if (this.keysHeld.has('ArrowUp')) this.player1.setDirection('up');
      else if (this.keysHeld.has('ArrowDown')) this.player1.setDirection('down');
      else if (this.keysHeld.has('ArrowLeft')) this.player1.setDirection('left');
      else if (this.keysHeld.has('ArrowRight')) this.player1.setDirection('right');
    }

    // Player 2 - WASD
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
      this.gameState = 'lost';
      statusEl.textContent = 'Player 2 Wins! Press R to restart';
      statusEl.style.color = '#9b59b6';
      return;
    }
    if (this.player2.bar <= 0) {
      this.gameState = 'lost';
      statusEl.textContent = 'Player 1 Wins! Press R to restart';
      statusEl.style.color = '#3498db';
      return;
    }

    // Check snake collisions with players
    for (const snake of [this.snake1, this.snake2]) {
      for (const player of [this.player1, this.player2]) {
        const dx = player.x - snake.head.x;
        const dy = player.y - snake.head.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        const cooldownKey = `${player.name}-${snake.type}`;
        const lastTouch = this.touchCooldown.get(cooldownKey) || 0;
        const now = performance.now();

        if (dist < 0.7 && now - lastTouch > 500) {  // 500ms cooldown between hits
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

      // Snake 1 chases the closest player, avoids snake 2
      const dist1_s1 = Math.abs(this.player1.x - this.snake1.head.x) + Math.abs(this.player1.y - this.snake1.head.y);
      const dist2_s1 = Math.abs(this.player2.x - this.snake1.head.x) + Math.abs(this.player2.y - this.snake1.head.y);
      const target1 = dist1_s1 < dist2_s1
        ? { x: Math.round(this.player1.x), y: Math.round(this.player1.y) }
        : { x: Math.round(this.player2.x), y: Math.round(this.player2.y) };
      this.snake1.update(deltaTime, target1, snake2Positions);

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

    if (this.gameState === 'lost') {
      // Don't update status here - it's set in checkCollisions
    } else {
      const seconds = Math.floor(this.survivalTime / 1000);
      statusEl.textContent = `P1: Arrows | P2: WASD | Green snake +20 HP | Red snake -5 HP | Time: ${seconds}s`;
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

    // Draw winner screen if game is over
    if (this.gameState === 'lost') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = '#fff';
      ctx.font = 'bold 36px Arial';
      ctx.textAlign = 'center';

      const winner = this.player1.bar <= 0 ? 'Player 2' : 'Player 1';
      const winnerColor = this.player1.bar <= 0 ? '#9b59b6' : '#3498db';

      ctx.fillStyle = winnerColor;
      ctx.fillText(`${winner} Wins!`, canvas.width / 2, canvas.height / 2 - 20);

      ctx.fillStyle = '#fff';
      ctx.font = '20px Arial';
      ctx.fillText('Press R to play again', canvas.width / 2, canvas.height / 2 + 20);
      ctx.textAlign = 'left';
    }
  }

  restart() {
    this.survivalTime = 0;
    this.touchCooldown.clear();
    maze = generateMaze();
    this.player1 = new Player(START.x, START.y, '#3498db', 'P1');
    this.player2 = new Player(START2.x, START2.y, '#9b59b6', 'P2');
    const snake1Spawn = findSnakeSpawn();
    this.snake1 = new Snake(snake1Spawn.x, snake1Spawn.y, 'plus');
    const snake2Spawn = findSecondSnakeSpawn(snake1Spawn);
    this.snake2 = new Snake(snake2Spawn.x, snake2Spawn.y, 'minus');
    this.gameState = 'playing';
  }

  start() {
    this.lastTime = performance.now();
    requestAnimationFrame((t) => this.update(t));
  }
}

const game = new Game();
game.start();
