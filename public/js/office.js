// Frontend canvas renderer for both public pages and the planner.
// The planner supplies goal information through a callback. The office owns
// the grid, movement and rendering state without writing planner data.
// Return sync for goal changes and refresh for theme changes.

//
// ROOM GENERATION & DRAWING
// layoutRandom()       - Seeded randomness for repeatable layouts.
// drawRectangle()      - Draws rectangles on the selected canvas.
// markBlockedTile()    - Marks a tile as an obstacle for BFS.
// addSeat()            - Registers a seat and its occupant.
// drawChair()          - Draws a chair and registers it as a seat.
// drawPlant()          - Draws a plant and blocks its tile.
// drawRoom()           - Generates rooms, furniture, walls and entrances.
//
// PATHFINDING & DESTINATIONS
// findPath()           - BFS shortest path avoiding static obstacles.
// randomWalkableTile() - Finds a random unblocked destination.
// preferredSeat()      - Chooses seat type based on goal hours and probability.
// chooseDestination()  - Selects destination, manages reservations and calls BFS.
//
// CHARACTER BEHAVIOR & RENDERING
// updateCharacter()    - Handles states, timers, movement and direction.
// drawCharacter()      - Draws the sprite and walking/sitting poses.
// drawScene()          - Copies cached background, draws monitors and characters.
// themeColor()         - Converts and caches room colors for light mode.
// drawLabels()         - Draws goal names and reduces label overlap.
//
// GOAL SYNCHRONIZATION
// spawnCharacter()     - Creates, places and registers a character.
// assignGoal()         - Assigns goal ID, name, hours and shirt color.
// syncGoals()          - Updates characters and adjusts population.
//
// INITIALIZATION & ANIMATION
// buildOfficeLayout()  - Rebuilds grid, rooms, obstacles and population.
// resizeOffice()       - Adjusts canvas dimensions and rebuilds layout.
// animateFrame()       - Updates characters and schedules the next frame.
//
// PUBLIC METHODS
// sync()              - Updates goal characters without rebuilding rooms.
// refresh()           - Rebuilds the entire office layout.
//

export function createOffice(canvas, getGoals) {
  // -- Canvas, palette and scene state --
  // The 2D context draws rectangles and text. Each grid tile spans 16 canvas pixels.
  const canvasContext = canvas.getContext("2d"),
    TILE_SIZE = 16,
    skinColors = ["#f2c9a0", "#d9a273", "#a9704a", "#6b4429"],
    hairColors = [
      "#22d3ee",
      "#8b5cf6",
      "#ff6b4a",
      "#1b1b26",
      "#e8e8f0",
      "#f5b83d",
    ],
    shirtColors = [
      "#22d3ee",
      "#a78bfa",
      "#ff6b4a",
      "#34d399",
      "#f5b83d",
      "#e8e8f0",
      "#f472b6",
    ];
  // Pixel dimensions size the visible canvas. Rows and columns size the collision grid.
  let canvasWidth,
    canvasHeight,
    columns,
    rows,
    roomCanvas,
    drawingContext,
    blockedTiles,
    seats,
    desks,
    characters = [],
    elapsedSeconds = 0,
    layoutSeed = 11,
    lastFrameTime = 0,
    ambientCharacterCount = 0,
    lightTheme = false,
    paintingRooms = false;
  // Convert each room color once. The draw helper selects the cached conversion when painting rooms.
  const themeColorCache = {};
  // A fixed seed means resizing gives the same room sequence.
  function layoutRandom() {
    layoutSeed = (layoutSeed * 16807) % 2147483647;
    return layoutSeed / 2147483647;
  }

  // Pixel rectangles paint either the room cache or the visible canvas, depending on the drawing context.
  const pickRandom = (items) => items[Math.floor(Math.random() * items.length)],
    drawRectangle = (x, y, width, height, color) => {
      drawingContext.fillStyle = paintingRooms ? themeColor(color) : color;
      drawingContext.fillRect(x, y, width, height);
    },
    // The row-major index locates one obstacle flag within the flat tile array.
    markBlockedTile = (tileX, tileY) => {
      blockedTiles[tileY * columns + tileX] = 1;
    };
  // Register the seat separately from the artwork. A desk points to its seat for monitor animation.
  function addSeat(tileX, tileY, facing, kind, desk) {
    const seat = { tileX, tileY, facing, kind, occupant: null };
    seats.push(seat);
    if (desk) desk.seat = seat;
  }
  // Convert tile coordinates to canvas pixels. Facing changes the painted chair edge.
  function drawChair(tileX, tileY, facing, kind, desk) {
    const pixelX = tileX * TILE_SIZE,
      pixelY = tileY * TILE_SIZE;
    drawRectangle(pixelX + 3, pixelY + 4, 10, 9, "#3d3178");
    drawRectangle(
      pixelX + 3,
      facing == "u" ? pixelY + 11 : pixelY + 3,
      10,
      3,
      "#5b49b8",
    );
    addSeat(tileX, tileY, facing, kind, desk);
  }
  // Layer a pot and leaves, then mark the occupied tile as an obstacle.
  function drawPlant(tileX, tileY) {
    const pixelX = tileX * TILE_SIZE,
      pixelY = tileY * TILE_SIZE;
    drawRectangle(pixelX + 4, pixelY + 10, 8, 5, "#b4533f");
    drawRectangle(pixelX + 3, pixelY + 3, 10, 8, "#1f8a5b");
    drawRectangle(pixelX + 5, pixelY + 1, 6, 6, "#34d399");
    drawRectangle(pixelX + 2, pixelY + 6, 4, 4, "#34d399");
    drawRectangle(pixelX + 10, pixelY + 5, 4, 4, "#2fb67f");
    markBlockedTile(tileX, tileY);
  }
  // -- Room art and walkable tiles --
  // Room types share dimensions but have different floor patterns, furniture and seat locations.
  function drawRoom(originX, originY, type) {
    const roomWidth = 10,
      roomHeight = 7,
      floorColors = {
        office: ["#122029", "#15303a"],
        meet: ["#171a2b", "#1c2036"],
        lounge: ["#251c2e", "#2c2237"],
        kitchen: ["#172229", "#1e2c34"],
      }[type],
      interiorTile = (i, j) => [originX + 1 + i, originY + 1 + j];
    // Paint the full floor before drawing walls and furniture over it.
    for (let tileY = originY; tileY < originY + roomHeight; tileY++)
      for (let tileX = originX; tileX < originX + roomWidth; tileX++) {
        const pixelX = tileX * TILE_SIZE,
          pixelY = tileY * TILE_SIZE;
        drawRectangle(pixelX, pixelY, TILE_SIZE, TILE_SIZE, floorColors[0]);
        if (type == "lounge")
          drawRectangle(pixelX, pixelY + 7, TILE_SIZE, 1, floorColors[1]);
        else if (type == "meet") {
          if ((tileX + tileY) & 1)
            drawRectangle(pixelX, pixelY, TILE_SIZE, TILE_SIZE, floorColors[1]);
        } else {
          drawRectangle(pixelX, pixelY, TILE_SIZE, 1, floorColors[1]);
          drawRectangle(pixelX, pixelY, 1, TILE_SIZE, floorColors[1]);
        }
      }
    for (let tileY = originY; tileY < originY + roomHeight; tileY++)
      for (let tileX = originX; tileX < originX + roomWidth; tileX++) {
        if (
          !(
            tileX == originX ||
            tileX == originX + roomWidth - 1 ||
            tileY == originY ||
            tileY == originY + roomHeight - 1
          )
        )
          continue;
        const pixelX = tileX * TILE_SIZE,
          pixelY = tileY * TILE_SIZE;
        // Leave two tiles walkable at the bottom entrance so paths can reach the interior.
        if (
          tileY == originY + roomHeight - 1 &&
          (tileX == originX + 4 || tileX == originX + 5)
        ) {
          drawRectangle(pixelX, pixelY, TILE_SIZE, TILE_SIZE, "#1b2133");
          continue;
        }
        if (tileY == originY) {
          drawRectangle(pixelX, pixelY, TILE_SIZE, TILE_SIZE, "#1f2536");
          drawRectangle(pixelX, pixelY, TILE_SIZE, 3, "#2d3550");
          drawRectangle(
            pixelX,
            pixelY + TILE_SIZE - 3,
            TILE_SIZE,
            3,
            "#0f1220",
          );
        } else {
          drawRectangle(pixelX, pixelY, TILE_SIZE, TILE_SIZE, "#191e2c");
          drawRectangle(pixelX, pixelY, TILE_SIZE, 3, "#2d3550");
        }
        markBlockedTile(tileX, tileY);
      }
    // Draw deterministic decorations so a same-sized rebuild recreates the same room.
    [2, 6].forEach((wallOffset) => {
      const pixelX = (originX + wallOffset) * TILE_SIZE,
        pixelY = originY * TILE_SIZE,
        decoration = Math.floor(layoutRandom() * 3);
      if (decoration == 0) {
        drawRectangle(pixelX + 1, pixelY + 3, 14, 10, "#0b0d14");
        drawRectangle(pixelX + 2, pixelY + 4, 12, 8, "#17506a");
        drawRectangle(pixelX + 2, pixelY + 4, 12, 2, "#22d3ee");
      } else if (decoration == 1) {
        drawRectangle(pixelX + 3, pixelY + 3, 10, 9, "#4c3d8f");
        drawRectangle(pixelX + 4, pixelY + 4, 8, 7, "#ff6b4a");
        drawRectangle(pixelX + 4, pixelY + 8, 8, 3, "#8b5cf6");
      } else {
        drawRectangle(pixelX + 4, pixelY + 3, 8, 8, "#cfd6e6");
        drawRectangle(pixelX + 7, pixelY + 5, 1, 4, "#0b0d14");
        drawRectangle(pixelX + 7, pixelY + 8, 3, 1, "#0b0d14");
      }
    });
    // Furniture marks obstacles, and nearby walkable tiles can be registered as seats.
    if (type == "office") {
      for (const [i, j] of [
        [1, 0],
        [5, 0],
        [1, 3],
        [5, 3],
      ]) {
        const [tileX, tileY] = interiorTile(i, j),
          pixelX = tileX * TILE_SIZE,
          pixelY = tileY * TILE_SIZE,
          desk = { x: pixelX + 2, y: pixelY - 2 };
        drawRectangle(
          pixelX,
          pixelY + 2,
          2 * TILE_SIZE,
          TILE_SIZE - 3,
          "#2a3044",
        );
        drawRectangle(pixelX, pixelY + 2, 2 * TILE_SIZE, 2, "#3b4466");
        drawRectangle(pixelX + TILE_SIZE + 3, pixelY + 6, 7, 4, "#e5e7eb");
        drawRectangle(pixelX + TILE_SIZE + 9, pixelY + 4, 3, 3, "#ff6b4a");
        drawRectangle(pixelX + 3, pixelY + 10, 10, 3, "#0b0d14");
        markBlockedTile(tileX, tileY);
        markBlockedTile(tileX + 1, tileY);
        desks.push(desk);
        drawChair(tileX, tileY + 1, "u", "desk", desk);
      }
      drawPlant(...interiorTile(7, 0));
      drawPlant(...interiorTile(0, 4));
    } else if (type == "meet") {
      const [tileX, tileY] = interiorTile(2, 1),
        pixelX = tileX * TILE_SIZE,
        pixelY = tileY * TILE_SIZE;
      drawRectangle(
        pixelX + 1,
        pixelY + 2,
        4 * TILE_SIZE - 2,
        2 * TILE_SIZE - 4,
        "#262d44",
      );
      drawRectangle(pixelX + 1, pixelY + 2, 4 * TILE_SIZE - 2, 2, "#3a4466");
      drawRectangle(pixelX + 20, pixelY + 12, 10, 6, "#e5e7eb");
      drawRectangle(pixelX + 40, pixelY + 16, 5, 4, "#22d3ee");
      for (let i = 0; i < 4; i++) {
        markBlockedTile(tileX + i, tileY);
        markBlockedTile(tileX + i, tileY + 1);
        drawChair(tileX + i, tileY - 1, "d", "meet");
        drawChair(tileX + i, tileY + 2, "u", "meet");
      }
      drawPlant(...interiorTile(0, 0));
      drawPlant(...interiorTile(7, 4));
    } else if (type == "lounge") {
      const [tileX, tileY] = interiorTile(2, 1),
        pixelX = tileX * TILE_SIZE,
        pixelY = tileY * TILE_SIZE;
      drawRectangle(pixelX, pixelY, 4 * TILE_SIZE, 3 * TILE_SIZE, "#2b1f45");
      drawRectangle(
        pixelX + 2,
        pixelY + 2,
        4 * TILE_SIZE - 4,
        3 * TILE_SIZE - 4,
        "#3b2a66",
      );
      drawRectangle(
        pixelX + 6,
        pixelY + 6,
        4 * TILE_SIZE - 12,
        3 * TILE_SIZE - 12,
        "#4a3585",
      );
      const [sofaTileX, sofaTileY] = interiorTile(2, 0);
      drawRectangle(
        sofaTileX * TILE_SIZE,
        sofaTileY * TILE_SIZE + 3,
        3 * TILE_SIZE,
        TILE_SIZE - 3,
        "#6d4bd6",
      );
      drawRectangle(
        sofaTileX * TILE_SIZE,
        sofaTileY * TILE_SIZE + 3,
        3 * TILE_SIZE,
        4,
        "#8b6cf0",
      );
      for (let i = 0; i < 3; i++)
        addSeat(sofaTileX + i, sofaTileY, "d", "lounge");
      const [tableTileX, tableTileY] = interiorTile(3, 2);
      drawRectangle(
        tableTileX * TILE_SIZE + 3,
        tableTileY * TILE_SIZE + 4,
        10,
        8,
        "#2a3044",
      );
      drawRectangle(
        tableTileX * TILE_SIZE + 3,
        tableTileY * TILE_SIZE + 4,
        10,
        2,
        "#3b4466",
      );
      markBlockedTile(tableTileX, tableTileY);
      drawPlant(...interiorTile(7, 0));
      drawPlant(...interiorTile(0, 4));
    } else {
      for (let i = 0; i < 5; i++) {
        const [tileX, tileY] = interiorTile(1 + i, 0),
          pixelX = tileX * TILE_SIZE,
          pixelY = tileY * TILE_SIZE;
        drawRectangle(pixelX, pixelY + 1, TILE_SIZE, TILE_SIZE - 2, "#2d3548");
        drawRectangle(pixelX, pixelY + 1, TILE_SIZE, 3, "#44506f");
        drawRectangle(pixelX + 7, pixelY + 6, 2, 6, "#0b0d14");
        markBlockedTile(tileX, tileY);
      }
      const [coffeeTileX, coffeeTileY] = interiorTile(6, 0);
      drawRectangle(
        coffeeTileX * TILE_SIZE + 2,
        coffeeTileY * TILE_SIZE - 1,
        12,
        15,
        "#3a4260",
      );
      drawRectangle(
        coffeeTileX * TILE_SIZE + 4,
        coffeeTileY * TILE_SIZE + 2,
        8,
        5,
        "#0b0d14",
      );
      drawRectangle(
        coffeeTileX * TILE_SIZE + 11,
        coffeeTileY * TILE_SIZE + 9,
        2,
        2,
        "#ff6b4a",
      );
      markBlockedTile(coffeeTileX, coffeeTileY);
      addSeat(coffeeTileX, coffeeTileY + 1, "u", "coffee");
      const [fridgeTileX, fridgeTileY] = interiorTile(0, 0);
      drawRectangle(
        fridgeTileX * TILE_SIZE + 1,
        fridgeTileY * TILE_SIZE - 2,
        14,
        18,
        "#46506b",
      );
      drawRectangle(
        fridgeTileX * TILE_SIZE + 12,
        fridgeTileY * TILE_SIZE + 4,
        2,
        5,
        "#0b0d14",
      );
      markBlockedTile(fridgeTileX, fridgeTileY);
      const [islandTileX, islandTileY] = interiorTile(2, 2);
      drawRectangle(
        islandTileX * TILE_SIZE,
        islandTileY * TILE_SIZE + 2,
        3 * TILE_SIZE,
        TILE_SIZE - 3,
        "#2d3548",
      );
      drawRectangle(
        islandTileX * TILE_SIZE,
        islandTileY * TILE_SIZE + 2,
        3 * TILE_SIZE,
        3,
        "#44506f",
      );
      markBlockedTile(islandTileX, islandTileY);
      markBlockedTile(islandTileX + 1, islandTileY);
      markBlockedTile(islandTileX + 2, islandTileY);
      for (const dx of [0, 2]) {
        const pixelX = (islandTileX + dx) * TILE_SIZE,
          pixelY = (islandTileY + 1) * TILE_SIZE;
        drawRectangle(pixelX + 4, pixelY + 5, 8, 7, "#5b49b8");
        addSeat(islandTileX + dx, islandTileY + 1, "u", "stool");
      }
      drawPlant(...interiorTile(7, 4));
    }
    if (layoutRandom() < 0.6 && originX + 10 < columns)
      drawPlant(originX + 10, originY + roomHeight - 1);
  }
  // -- Breadth-first search on the tile grid --
  // Breadth-first search visits the nearest tiles first. It remembers which
  // tile led to each neighbor, then traces those links back from the target.
  function findPath(startX, startY, targetX, targetY) {
    // Encode a tile as its row offset plus column. Division and remainder recover its coordinates.
    const start = startY * columns + startX;
    const target = targetY * columns + targetX;
    const queue = [start];
    // A typed integer array fits one predecessor per tile. The -1 sentinel means unvisited.
    const previous = new Int32Array(columns * rows).fill(-1);
    previous[start] = start;
    // Check the four orthogonal steps in order. No diagonal step can cut through a wall.
    const directions = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    // Read the queue from the front and append new neighbors at the end. This explores by distance.
    for (let index = 0; index < queue.length && previous[target] < 0; index++) {
      const tile = queue[index];
      const x = tile % columns;
      const y = Math.floor(tile / columns);
      for (const [stepX, stepY] of directions) {
        const nextX = x + stepX;
        const nextY = y + stepY;
        // Reject out-of-grid coordinates before indexing. Then skip walls and previously queued tiles.
        if (nextX < 0 || nextY < 0 || nextX >= columns || nextY >= rows)
          continue;
        const neighbor = nextY * columns + nextX;
        if (previous[neighbor] >= 0 || blockedTiles[neighbor]) continue;
        previous[neighbor] = tile;
        queue.push(neighbor);
      }
    }

    // No route leaves the target unvisited. Otherwise follow predecessors from target back to start.
    if (previous[target] < 0) return null;
    const path = [];
    for (let tile = target; tile !== start; tile = previous[tile]) {
      path.push([tile % columns, Math.floor(tile / columns)]);
    }
    // Reverse the collected steps so the next tile is first. The starting tile is already occupied.
    return path.reverse();
  }

  // -- Destinations, seat reservations and movement --
  // Try unblocked tiles when seats are unavailable. Spawning also tries to avoid other actors.
  function randomWalkableTile(avoidOccupied = false) {
    let fallback = [0, 0];
    for (let attempt = 0; attempt < 200; attempt++) {
      const x = Math.floor(Math.random() * columns);
      const y = Math.floor(Math.random() * rows);
      if (blockedTiles[y * columns + x]) continue;
      fallback = [x, y];
      const occupied =
        avoidOccupied &&
        characters.some(
          (character) =>
            Math.floor(character.x / TILE_SIZE) === x &&
            Math.floor(character.y / TILE_SIZE) === y,
        );
      if (!occupied) return fallback;
    }
    return fallback;
  }

  // Scheduled goal hours make a character favor a desk and stay there longer.
  function preferredSeat(character, roll) {
    if (character.goalId != null) {
      const deskChance = character.hours > 0 ? 0.85 : 0.12;
      if (roll < deskChance) return "desk";
      if (roll < 0.6) return "coffee";
      if (roll < 0.8) return "lounge";
      return "meet";
    }
    if (roll < 0.5) return "desk";
    if (roll < 0.62) return "coffee";
    if (roll < 0.78) return "lounge";
    if (roll < 0.9) return "meet";
    return "stool";
  }

  // Prefer a free seat of the chosen type. Fall back to other seats or a walkable tile.
  function chooseDestination(character, spawning = false) {
    const freeSeats = seats.filter((seat) => !seat.occupant);
    const preference = preferredSeat(character, Math.random());
    const preferredSeats = freeSeats.filter((seat) => seat.kind === preference);
    const candidates = preferredSeats.length ? preferredSeats : freeSeats;
    const seat = candidates.length ? pickRandom(candidates) : null;
    const [targetX, targetY] = seat
      ? [seat.tileX, seat.tileY]
      : randomWalkableTile(spawning);
    if (character.seat) character.seat.occupant = null;
    character.seat = null;
    if (spawning) {
      character.x = targetX * TILE_SIZE + 8;
      character.y = targetY * TILE_SIZE + 13;
      character.state = "sit";
      character.secondsRemaining = 2 + Math.random() * 12;
      if (seat) character.direction = seat.facing;
    } else {
      const startX = Math.floor(character.x / TILE_SIZE);
      const startY = Math.floor((character.y - 4) / TILE_SIZE);
      // The sprite stores pixel coordinates. Convert its standing anchor back to a grid tile.
      const path = findPath(startX, startY, targetX, targetY);
      if (!path) {
        character.state = "wait";
        character.secondsRemaining = 1;
        return;
      }
      character.path = path;
      character.state = "walk";
    }
    // Reserve the destination after finding a path so another character cannot pick it.
    if (seat) {
      seat.occupant = character;
      character.seat = seat;
    }
  }

  // Sitting and waiting use a countdown. Walking consumes a path one tile at a time.
  function updateCharacter(character, seconds) {
    if (character.state !== "walk") {
      character.secondsRemaining -= seconds;
      if (character.secondsRemaining <= 0) chooseDestination(character);
      return;
    }

    // An empty path means arrival. The chosen seat and goal hours determine the pause.
    const nextTile = character.path[0];
    if (!nextTile) {
      character.state = "sit";
      if (!character.seat) character.secondsRemaining = 2 + Math.random() * 4;
      else if (character.seat.kind === "coffee")
        character.secondsRemaining = 3 + Math.random() * 3;
      else
        character.secondsRemaining =
          (character.hours > 0 ? 16 : 6) + Math.random() * 16;
      if (character.seat) character.direction = character.seat.facing;
      return;
    }

    const targetX = nextTile[0] * TILE_SIZE + 8;
    const targetY = nextTile[1] * TILE_SIZE + 13;
    const dx = targetX - character.x;
    const dy = targetY - character.y;
    const distance = Math.hypot(dx, dy);
    // At 34 canvas pixels per second, elapsed time keeps speed independent of frame rate.
    const step = 34 * seconds;
    // Snap to a nearby target to avoid overshoot. Otherwise move along the normalized direction.
    if (distance <= step) {
      character.x = targetX;
      character.y = targetY;
      character.path.shift();
    } else {
      character.x += (dx / distance) * step;
      character.y += (dy / distance) * step;
    }
    // The larger movement component determines the direction the sprite faces.
    if (Math.abs(dx) > Math.abs(dy)) character.direction = dx > 0 ? "r" : "l";
    else if (distance > 0.5) character.direction = dy > 0 ? "d" : "u";
  }

  // -- Character sprites, monitors and frame composition --
  // Layer pixel rectangles for the shadow, head, shirt and legs around the sprite anchor.
  function drawCharacter(character) {
    const seated =
        character.state == "sit" &&
        character.seat &&
        character.seat.kind != "coffee",
      walking = character.state == "walk",
      // Truncate the animation phase and take its low bit to alternate the two stride poses.
      stride = walking ? ((elapsedSeconds * 8) | 0) & 1 : 0,
      spriteX = Math.round(character.x) - 5,
      spriteY =
        Math.round(character.y) -
        15 +
        (seated ? 3 : 0) -
        (walking && stride ? 1 : 0),
      outline = "#0b0d14";
    if (!seated)
      drawRectangle(
        spriteX + 1,
        Math.round(character.y) - 1,
        10,
        3,
        "rgba(0,0,0,.35)",
      );
    drawRectangle(
      spriteX + 3,
      spriteY,
      6,
      6,
      character.direction == "u" ? character.hair : character.skin,
    );
    drawRectangle(spriteX + 2, spriteY + 1, 1, 3, character.hair);
    drawRectangle(spriteX + 9, spriteY + 1, 1, 3, character.hair);
    if (character.direction != "u") {
      drawRectangle(spriteX + 3, spriteY, 6, 2, character.hair);
      if (character.direction == "d") {
        drawRectangle(spriteX + 4, spriteY + 3, 1, 1, outline);
        drawRectangle(spriteX + 7, spriteY + 3, 1, 1, outline);
      } else
        drawRectangle(
          character.direction == "l" ? spriteX + 3 : spriteX + 8,
          spriteY + 3,
          1,
          1,
          outline,
        );
    }
    drawRectangle(spriteX + 2, spriteY + 6, 8, 6, character.shirt);
    drawRectangle(spriteX + 1, spriteY + 7, 1, 4, character.shirt);
    drawRectangle(spriteX + 10, spriteY + 7, 1, 4, character.shirt);
    drawRectangle(spriteX + 1, spriteY + 11, 1, 1, character.skin);
    drawRectangle(spriteX + 10, spriteY + 11, 1, 1, character.skin);
    if (!seated) {
      const leftLeg = stride ? 3 : 2,
        rightLeg = stride ? 2 : 3;
      drawRectangle(spriteX + 3, spriteY + 12, 2, leftLeg, character.pants);
      drawRectangle(spriteX + 7, spriteY + 12, 2, rightLeg, character.pants);
      drawRectangle(spriteX + 3, spriteY + 12 + leftLeg, 2, 1, outline);
      drawRectangle(spriteX + 7, spriteY + 12 + rightLeg, 2, 1, outline);
    }
  }
  // Reuse the static backdrop and draw changing details in front of it in depth order.
  function drawScene() {
    drawingContext = canvasContext;
    canvasContext.drawImage(roomCanvas, 0, 0);
    desks.forEach((desk) => {
      // A reservation lights the monitor only once the character is sitting at that desk.
      const monitorOn =
        desk.seat && desk.seat.occupant && desk.seat.occupant.state == "sit";
      drawRectangle(desk.x, desk.y, 12, 9, "#0b0d14");
      drawRectangle(
        desk.x + 1,
        desk.y + 1,
        10,
        6,
        monitorOn ? "#22d3ee" : "#10303a",
      );
      // Each lit screen has three bars whose widths vary with frame time.
      if (monitorOn)
        for (let i = 0; i < 3; i++)
          drawRectangle(
            desk.x + 2,
            desk.y + 2 + i * 2,
            3 + (((elapsedSeconds * 3 + i * 5) | 0) % 6),
            1,
            "#c7f9ff",
          );
      drawRectangle(desk.x + 5, desk.y + 9, 2, 2, "#0b0d14");
    });
    [...characters]
      .sort((first, second) => first.y - second.y)
      .forEach(drawCharacter);
    drawLabels();
  }
  // -- Light theme palette --
  // Shift the original room colors to lighter tones, leaving sprite colors intact.
  function themeColor(color) {
    if (!lightTheme || color[0] != "#") return color;
    if (themeColorCache[color]) return themeColorCache[color];
    const red = parseInt(color.slice(1, 3), 16) / 255,
      green = parseInt(color.slice(3, 5), 16) / 255,
      blue = parseInt(color.slice(5, 7), 16) / 255,
      brightest = Math.max(red, green, blue),
      darkest = Math.min(red, green, blue),
      lightness = (brightest + darkest) / 2,
      range = brightest - darkest;
    let hue = 0,
      saturation = 0;
    // Find hue and saturation from the RGB channel range. Gray shades keep zero saturation.
    if (range) {
      saturation = range / (1 - Math.abs(2 * lightness - 1));
      if (brightest === red) hue = ((green - blue) / range + 6) % 6;
      else if (brightest === green) hue = (blue - red) / range + 2;
      else hue = (red - green) / range + 4;
    }
    // Lift dark room colors, then choose the matching RGB sector and round channels down.
    const newLightness = 0.97 - 0.88 * lightness,
      chroma =
        (1 - Math.abs(2 * newLightness - 1)) * Math.min(1, saturation * 0.75),
      secondary = chroma * (1 - Math.abs((hue % 2) - 1)),
      offset = newLightness - chroma / 2,
      channels = [
        [chroma, secondary, 0],
        [secondary, chroma, 0],
        [0, chroma, secondary],
        [0, secondary, chroma],
        [secondary, 0, chroma],
        [chroma, 0, secondary],
      ][Math.min(5, hue | 0)];
    return (themeColorCache[color] =
      `rgb(${((channels[0] + offset) * 255) | 0},${((channels[1] + offset) * 255) | 0},${((channels[2] + offset) * 255) | 0})`);
  }
  // -- Goal characters and labels --
  // Position, path, seat and timers drive behavior. Palette fields drive the sprite drawing.
  function spawnCharacter(goal) {
    const character = {
      x: 0,
      y: 0,
      path: [],
      seat: null,
      state: "sit",
      secondsRemaining: 0,
      direction: "d",
      skin: pickRandom(skinColors),
      hair: pickRandom(hairColors),
      casualShirt: pickRandom(shirtColors),
      pants: pickRandom(["#252b40", "#1c2030", "#3a3350"]),
    };
    assignGoal(character, goal);
    chooseDestination(character, true);
    characters.push(character);
  }

  // A missing goal restores the casual shirt and clears labels and recorded hours.
  function assignGoal(character, goal) {
    character.goalId = goal?.id ?? null;
    character.hours = goal?.hours ?? 0;
    character.name = goal?.name ?? "";
    character.shirt = goal?.color ?? character.casualShirt;
  }

  // Active and archived views supply different goal snapshots through getGoals.
  function syncGoals() {
    const goals = getGoals() || [];
    const desiredCount = Math.max(ambientCharacterCount, goals.length);

    // Reuse actors where possible so editing a goal or its hours does not
    // teleport the office. Release seats when removing surplus actors.
    while (characters.length > desiredCount) {
      const character = characters.pop();
      if (character.seat) character.seat.occupant = null;
    }
    for (const [index, character] of characters.entries())
      assignGoal(character, goals[index]);
    while (characters.length < desiredCount)
      spawnCharacter(goals[characters.length]);
  }

  // Center goal names above their sprites and clamp the labels to the canvas bounds.
  function drawLabels() {
    const occupied = [];
    canvasContext.font = "bold 6px ui-monospace,Menlo,monospace";
    canvasContext.textAlign = "center";
    for (const character of characters) {
      if (!character.name) continue;
      const width = Math.min(
        canvasWidth,
        Math.ceil(canvasContext.measureText(character.name).width) + 4,
      );
      const center = Math.min(
        canvasWidth - width / 2,
        Math.max(width / 2, Math.round(character.x)),
      );
      const seated =
        character.state === "sit" &&
        character.seat &&
        character.seat.kind !== "coffee";
      const preferredY = Math.round(character.y) - (seated ? 20 : 23);
      let labelY = Math.max(0, Math.min(canvasHeight - 10, preferredY));
      const overlaps = (y) =>
        occupied.some(
          (label) =>
            Math.abs(label.center - center) < (label.width + width) / 2 &&
            Math.abs(label.y - y) < 10,
        );
      // On a narrow canvas, find a nearby free label row when actors bunch up.
      for (
        let offset = 0;
        overlaps(labelY) && offset < canvasHeight;
        offset += 10
      ) {
        const above = labelY - offset;
        const below = labelY + offset;
        if (above >= 0 && !overlaps(above)) labelY = above;
        else if (below <= canvasHeight - 10 && below >= 0 && !overlaps(below))
          labelY = below;
      }
      occupied.push({ center, width, y: labelY });
      drawRectangle(
        Math.floor(center - width / 2),
        labelY,
        width,
        9,
        "rgba(9,10,15,.82)",
      );
      drawRectangle(
        Math.floor(center - width / 2),
        labelY + 9,
        width,
        1,
        character.shirt,
      );
      canvasContext.fillStyle = "#fff";
      canvasContext.fillText(
        character.name,
        center,
        labelY + 7,
        Math.max(1, width - 4),
      );
    }
  }

  // -- Layout cache, resizing and animation --
  // Cache the static rooms in an offscreen canvas for reuse on every frame.
  function buildOfficeLayout() {
    lightTheme = document.documentElement.dataset.theme == "light";
    paintingRooms = true;
    columns = Math.ceil(canvasWidth / TILE_SIZE);
    rows = Math.ceil(canvasHeight / TILE_SIZE);
    // Store one byte per tile. New tiles start unblocked until room art marks obstacles.
    blockedTiles = new Uint8Array(columns * rows);
    seats = [];
    desks = [];
    layoutSeed = 11;
    roomCanvas = document.createElement("canvas");
    roomCanvas.width = columns * TILE_SIZE;
    roomCanvas.height = rows * TILE_SIZE;
    // Paint the floor grid and rooms once. drawScene copies the cache each frame.
    drawingContext = roomCanvas.getContext("2d");
    for (let tileY = 0; tileY < rows; tileY++) {
      for (let tileX = 0; tileX < columns; tileX++) {
        const pixelX = tileX * TILE_SIZE;
        const pixelY = tileY * TILE_SIZE;
        const floorColor = (tileX + tileY) % 2 ? "#0f131c" : "#11151f";
        drawRectangle(pixelX, pixelY, TILE_SIZE, TILE_SIZE, floorColor);
        drawRectangle(pixelX, pixelY, TILE_SIZE, 1, "#151a27");
        drawRectangle(pixelX, pixelY, 1, TILE_SIZE, "#151a27");
      }
    }
    // Leave corridors between the seeded rooms and scale the ambient population to the layout.
    let roomCount = 0;
    for (let roomY = 1; roomY + 7 <= rows; roomY += 9)
      for (let roomX = 1; roomX + 10 <= columns; roomX += 12) {
        drawRoom(
          roomX,
          roomY,
          ["office", "office", "meet", "lounge", "kitchen", "office"][
            Math.floor(layoutRandom() * 6)
          ],
        );
        roomCount++;
      }
    paintingRooms = false;
    characters = [];
    ambientCharacterCount = Math.min(26, Math.max(5, roomCount * 2));
    syncGoals();
  }

  // Draw at roughly half viewport resolution and let CSS scale up the pixel art.
  function resizeOffice() {
    canvasWidth = Math.ceil(innerWidth / 2);
    canvasHeight = Math.ceil(innerHeight / 2);
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    buildOfficeLayout();
    drawScene();
  }

  // The browser gives a timestamp before repaint. Cap large jumps when a tab resumes.
  function animateFrame(timestamp) {
    const seconds = Math.min(0.05, (timestamp - lastFrameTime) / 1000 || 0);
    lastFrameTime = timestamp;
    elapsedSeconds += seconds;
    for (const character of characters) updateCharacter(character, seconds);
    drawScene();
    // Queue the next frame only after this update and draw have finished.
    requestAnimationFrame(animateFrame);
  }

  addEventListener("resize", resizeOffice);
  // Pointer motion offsets the backdrop through CSS and leaves tile coordinates unchanged.
  addEventListener("pointermove", (event) => {
    canvas.style.setProperty(
      "--ax",
      (0.5 - event.clientX / innerWidth) * 20 + "px",
    );
    canvas.style.setProperty(
      "--ay",
      (0.5 - event.clientY / innerHeight) * 14 + "px",
    );
  });
  resizeOffice();
  // Reduced-motion mode keeps the initial scene and goal updates without the walking loop.
  if (!matchMedia("(prefers-reduced-motion:reduce)").matches)
    requestAnimationFrame(animateFrame);
  return {
    sync() {
      syncGoals();
      drawScene();
    },
    refresh: resizeOffice,
  };
}
