"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createGaitState,
  updateGaitState,
  computeLimbPose,
  stepMovingPlatform,
  applyBouncePad
} = require("./melon-logic.js");

test("gait phase advances proportionally with ground speed and never skates at zero velocity", () => {
  const gait = createGaitState();
  const initialPhase = gait.walkPhase;
  updateGaitState(gait, { vx: 0, vy: 0, onGround: true, swim: false }, 1);
  assert.equal(gait.strideBlend, 0);
  assert.equal(gait.walkPhase, initialPhase);

  let steps = 0;
  for (let i = 0; i < 60; i++) {
    const res = updateGaitState(gait, { vx: 5, vy: 0, onGround: true, swim: false }, 1);
    if (res.footstep) steps++;
  }
  assert.ok(gait.strideBlend > 0.9, "Running should ramp strideBlend near 1");
  assert.ok(steps >= 3, "Running 60 frames should produce multiple footstep plant events");

  const phaseBeforeStop = gait.walkPhase;
  for (let i = 0; i < 30; i++) {
    updateGaitState(gait, { vx: 0, vy: 0, onGround: true, swim: false }, 1);
  }
  assert.ok(gait.strideBlend < 0.05, "Stopping should settle strideBlend back toward rest");
  assert.ok(Math.abs(gait.walkPhase - phaseBeforeStop) <= Math.PI, "Settling should not keep advancing walk cycles");
});

test("computeLimbPose generates opposing legs, knee flexion, and distinct air/swim poses", () => {
  const gait = createGaitState();
  for (let i = 0; i < 12; i++) {
    updateGaitState(gait, { vx: 4.5, vy: 0, onGround: true, swim: false }, 1);
  }
  const walkPose = computeLimbPose(gait, { vx: 4.5, vy: 0, onGround: true, swim: false, facing: 1 });
  // Opposing leg & arm swing: frontHip and backHip should oppose, and frontShoulder opposes frontHip
  assert.ok(walkPose.frontHip * walkPose.backHip <= 0.02, "Walking legs should swing in opposition");
  assert.ok(walkPose.frontKnee >= 0 && walkPose.backKnee >= 0, "Knee flexion stays anatomically forward-hinged");

  const jumpPose = computeLimbPose(gait, { vx: 2, vy: -9, onGround: false, swim: false, facing: 1 });
  assert.ok(jumpPose.squashY > 1 && jumpPose.squashX < 1, "Jumping upward stretches vertically");
  assert.ok(jumpPose.frontKnee > 0.8, "Jumping tucks front knee");

  const swimPose = computeLimbPose(gait, { vx: 2, vy: 0, onGround: false, swim: true, facing: 1 });
  assert.ok(swimPose.torsoLean > 0.35, "Swimming leans body forward horizontally");
});

test("stepMovingPlatform updates position smoothly and reports delta", () => {
  const p = { x: 500, y: 400, baseX: 500, baseY: 400, moveX: 100, moveY: 0, speed: 1, phase: 0 };
  const step1 = stepMovingPlatform(p, Math.PI / 2);
  assert.ok(Math.abs(step1.x - 600) < 0.01);
  assert.ok(step1.dx > 0);
});

test("applyBouncePad launches descending player upward", () => {
  const player = { x: 100, y: 360, w: 42, h: 54, vy: 4, onGround: true, groundPound: true };
  const spring = { x: 95, y: 410, w: 56, h: 16, power: 17, bounceAnim: 0 };
  const triggered = applyBouncePad(player, spring);
  assert.equal(triggered, true);
  assert.equal(player.vy, -17);
  assert.equal(player.onGround, false);
  assert.equal(player.groundPound, false);
  assert.ok(spring.bounceAnim > 0);
});
