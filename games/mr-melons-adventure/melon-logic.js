(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.MelonLogic = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function lerp(a, b, t) {
    return a + (b - a) * clamp(t, 0, 1);
  }

  function createGaitState() {
    return {
      walkPhase: 0,
      strideBlend: 0,
      idleTime: 0,
      swimPhase: 0,
      blinkTimer: 180,
      shootTimer: 0,
      freezeTimer: 0,
      lastSinSign: 0
    };
  }

  /**
   * Advances character gait state synchronized to horizontal distance traveled
   * on solid ground so the character never skates when accelerating or braking.
   */
  function updateGaitState(gait, input, dt) {
    const stepDt = clamp(Number(dt) || 1, 0, 3);
    const vx = Number(input?.vx) || 0;
    const vy = Number(input?.vy) || 0;
    const onGround = Boolean(input?.onGround);
    const swim = Boolean(input?.swim);
    const speed = Math.abs(vx);

    gait.idleTime += 0.045 * stepDt;
    gait.shootTimer = Math.max(0, gait.shootTimer - stepDt);
    gait.freezeTimer = Math.max(0, gait.freezeTimer - stepDt);

    gait.blinkTimer -= stepDt;
    if (gait.blinkTimer <= -8) {
      gait.blinkTimer = 150 + ((Math.abs(Math.sin(gait.idleTime * 7.3)) * 140) | 0);
    }

    let footstep = false;

    if (swim) {
      const swimSpeed = Math.hypot(vx, vy);
      gait.swimPhase += (0.11 + swimSpeed * 0.035) * stepDt;
      gait.strideBlend = lerp(gait.strideBlend, 0, 0.18 * stepDt);
      gait.lastSinSign = 0;
    } else if (onGround) {
      const targetBlend = speed > 0.14 ? clamp(speed / 3.4, 0.18, 1) : 0;
      gait.strideBlend = lerp(gait.strideBlend, targetBlend, (targetBlend > gait.strideBlend ? 0.25 : 0.22) * stepDt);

      if (speed > 0.14) {
        const prevSin = Math.sin(gait.walkPhase);
        // Distance-coupled stride frequency: faster run -> faster cadence, zero speed -> zero phase advance.
        gait.walkPhase += speed * 0.072 * stepDt;
        const currSin = Math.sin(gait.walkPhase);
        if (gait.strideBlend > 0.32 && ((prevSin < 0 && currSin >= 0) || (prevSin > 0 && currSin <= 0))) {
          footstep = true;
        }
        gait.lastSinSign = Math.sign(currSin);
      } else {
        // Gently settle toward neutral standing phase when stopped.
        const nearestHalfPi = Math.round(gait.walkPhase / Math.PI) * Math.PI;
        gait.walkPhase = lerp(gait.walkPhase, nearestHalfPi, 0.2 * stepDt);
        gait.lastSinSign = 0;
      }
    } else {
      gait.strideBlend = lerp(gait.strideBlend, 0, 0.14 * stepDt);
      gait.lastSinSign = 0;
    }

    return { footstep };
  }

  /**
   * Computes articulated 2-joint hip/knee/ankle and shoulder/elbow angles
   * for natural human-like walking, idling, jumping, ground-pounding, and swimming.
   */
  function computeLimbPose(gait, input) {
    const vx = Number(input?.vx) || 0;
    const vy = Number(input?.vy) || 0;
    const onGround = Boolean(input?.onGround);
    const swim = Boolean(input?.swim);
    const groundPound = Boolean(input?.groundPound);
    const landing = Number(input?.landing) || 0;
    const facing = (Number(input?.facing) || 1) < 0 ? -1 : 1;
    const localVx = vx * facing; // positive when moving forward in facing direction

    const breathe = Math.sin(gait.idleTime * 1.4);
    const isBlinking = gait.blinkTimer <= 0;

    let torsoBob = breathe * 0.9;
    let torsoLean = clamp(localVx * 0.022, -0.14, 0.14);
    let squashX = 1;
    let squashY = 1;
    let leafAngle = breathe * 0.09 - clamp(localVx * 0.05, -0.25, 0.25);

    let frontHip = 0.06;
    let frontKnee = 0.08;
    let frontFoot = 0;
    let backHip = -0.06;
    let backKnee = 0.08;
    let backFoot = 0;

    let frontShoulder = 0.12 + breathe * 0.04;
    let frontElbow = -0.28;
    let backShoulder = -0.1 + breathe * 0.04;
    let backElbow = -0.22;

    if (swim) {
      const stroke = gait.swimPhase;
      torsoLean = 0.44 + Math.sin(stroke) * 0.06;
      torsoBob = Math.sin(stroke * 2) * 2.2;
      frontHip = -0.2 + Math.sin(stroke * 1.8) * 0.45;
      frontKnee = 0.35 + Math.max(0, Math.cos(stroke * 1.8)) * 0.4;
      backHip = -0.2 - Math.sin(stroke * 1.8) * 0.45;
      backKnee = 0.35 + Math.max(0, -Math.cos(stroke * 1.8)) * 0.4;
      frontShoulder = -0.45 + Math.cos(stroke) * 0.85;
      frontElbow = -0.55 - Math.max(0, Math.sin(stroke)) * 0.45;
      backShoulder = -0.45 - Math.cos(stroke) * 0.85;
      backElbow = -0.55 - Math.max(0, -Math.sin(stroke)) * 0.45;
      frontFoot = 0.35;
      backFoot = 0.35;
    } else if (groundPound) {
      torsoLean = 0.16;
      squashX = 1.12;
      squashY = 0.88;
      frontHip = -0.95;
      frontKnee = 1.45;
      backHip = -0.75;
      backKnee = 1.35;
      frontShoulder = -1.1;
      frontElbow = -0.8;
      backShoulder = 0.9;
      backElbow = -0.6;
      leafAngle = -0.45;
    } else if (!onGround) {
      const rise = clamp(-vy / 11, -1, 1); // +1 jumping up, -1 falling fast
      torsoLean = clamp(localVx * 0.032 - rise * 0.05, -0.18, 0.18);
      if (vy < 0) {
        const stretch = clamp(-vy / 16, 0, 0.14);
        squashX = 1 - stretch * 0.7;
        squashY = 1 + stretch;
        frontHip = -0.78;
        frontKnee = 1.15;
        frontFoot = 0.25;
        backHip = 0.48;
        backKnee = 0.24;
        backFoot = 0.35;
        frontShoulder = -1.25;
        frontElbow = -0.55;
        backShoulder = 0.75;
        backElbow = -0.45;
        leafAngle = 0.34;
      } else {
        squashX = 0.96;
        squashY = 1.05;
        frontHip = -0.34;
        frontKnee = 0.46;
        frontFoot = -0.15;
        backHip = 0.38;
        backKnee = 0.32;
        backFoot = 0.18;
        frontShoulder = -0.92;
        frontElbow = -0.35;
        backShoulder = 0.88;
        backElbow = -0.35;
        leafAngle = -0.42;
      }
    } else if (gait.strideBlend > 0.02) {
      const b = gait.strideBlend;
      const p = gait.walkPhase;
      const sF = Math.sin(p);
      const cF = Math.cos(p);
      const sB = Math.sin(p + Math.PI);
      const cB = Math.cos(p + Math.PI);

      // Torso rises when passing over the stance leg and dips at double support
      torsoBob = (1 - Math.abs(sF)) * 3.6 * b + breathe * 0.3 * (1 - b);
      torsoLean = clamp(localVx * 0.028 + Math.sin(p * 2) * 0.03 * b, -0.18, 0.18);

      // Hip swing: forward swing is positive angle toward facing direction (-theta in canvas down-Y)
      const strideArc = 0.66 * b;
      frontHip = lerp(0.06, sF * strideArc, b);
      backHip = lerp(-0.06, sB * strideArc, b);

      // Natural knee bend during forward swing lift (c > 0 means moving forward through swing)
      frontKnee = lerp(0.08, Math.max(0, cF) * 0.92 + Math.max(0, -sF) * 0.22, b);
      backKnee = lerp(0.08, Math.max(0, cB) * 0.92 + Math.max(0, -sB) * 0.22, b);

      // Ankle pitch: heel strike tilts toes up slightly, push-off points toes
      frontFoot = clamp(-cF * 0.24 * b, -0.28, 0.25);
      backFoot = clamp(-cB * 0.24 * b, -0.28, 0.25);

      // Opposite-phase arm swing with natural elbow bend
      const armArc = 0.72 * b;
      frontShoulder = lerp(0.12, sB * armArc, b);
      backShoulder = lerp(-0.1, sF * armArc, b);
      frontElbow = lerp(-0.28, -0.38 - Math.max(0, sB) * 0.52, b);
      backElbow = lerp(-0.22, -0.38 - Math.max(0, sF) * 0.52, b);

      leafAngle = -clamp(localVx * 0.06, -0.32, 0.32) + Math.sin(p * 2 - 0.5) * 0.14 * b;
    }

    // Apply landing impact squash
    if (landing > 0) {
      const impact = clamp(landing * 0.025, 0, 0.22);
      squashX += impact;
      squashY -= impact * 0.85;
      torsoBob += impact * 14;
      frontKnee = Math.max(frontKnee, impact * 2.8);
      backKnee = Math.max(backKnee, impact * 2.8);
    }

    // Shooting and freeze action arm overrides
    if (gait.shootTimer > 0) {
      const t = clamp(gait.shootTimer / 12, 0, 1);
      frontShoulder = lerp(frontShoulder, -1.42, t);
      frontElbow = lerp(frontElbow, -0.08, t);
      torsoLean -= 0.06 * t;
    }
    if (gait.freezeTimer > 0) {
      const t = clamp(gait.freezeTimer / 18, 0, 1);
      frontShoulder = lerp(frontShoulder, -1.9, t);
      backShoulder = lerp(backShoulder, 1.35, t);
      frontElbow = -0.2;
      backElbow = -0.2;
    }

    return {
      torsoBob,
      torsoLean,
      squashX,
      squashY,
      leafAngle,
      isBlinking,
      frontHip,
      frontKnee,
      frontFoot,
      backHip,
      backKnee,
      backFoot,
      frontShoulder,
      frontElbow,
      backShoulder,
      backElbow
    };
  }

  /**
   * Computes current position & frame delta for an oscillating moving platform.
   */
  function stepMovingPlatform(p, timeSec) {
    if (!p.moveX && !p.moveY) return { x: p.x, y: p.y, dx: 0, dy: 0 };
    const speed = p.speed || 1.35;
    const phase = p.phase || 0;
    const prevX = p.x;
    const prevY = p.y;
    const nextX = p.baseX + Math.sin(timeSec * speed + phase) * (p.moveX || 0);
    const nextY = p.baseY + Math.sin(timeSec * speed + phase) * (p.moveY || 0);
    p.x = nextX;
    p.y = nextY;
    return { x: nextX, y: nextY, dx: nextX - prevX, dy: nextY - prevY };
  }

  /**
   * Triggers a spring bounce pad launch when a player lands on top of a bounce pad.
   */
  function applyBouncePad(player, spring) {
    if (!player || !spring) return false;
    const overlapX = player.x + player.w > spring.x && player.x < spring.x + spring.w;
    const feetNearTop =
      player.vy >= 0 &&
      player.y + player.h >= spring.y - 4 &&
      player.y + player.h <= spring.y + spring.h + 14;
    if (!overlapX || !feetNearTop) return false;
    player.y = spring.y - player.h;
    player.vy = -(spring.power || 16.5);
    player.onGround = false;
    player.groundPound = false;
    spring.bounceAnim = 18;
    return true;
  }

  return {
    createGaitState,
    updateGaitState,
    computeLimbPose,
    stepMovingPlatform,
    applyBouncePad
  };
});
