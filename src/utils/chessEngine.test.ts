import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FISCHER_SAMPLE_PUZZLES,
  evaluatePuzzleMove,
  getLegalMovesForSquare,
} from './chessEngine';

test('rook legal moves stop at friendly pieces and can travel open file', () => {
  const puzzle = FISCHER_SAMPLE_PUZZLES[0];
  const moves = getLegalMovesForSquare(puzzle.initialBoard, 'd1');
  assert.ok(moves.includes('d8'));
  assert.ok(moves.includes('d4'));
  assert.ok(!moves.includes('g1'), 'rook cannot capture friendly king on g1');
  assert.ok(!moves.includes('h1'), 'rook cannot pass through friendly king on g1');
});

test('puzzle 1 rejects wrong legal move and solves on Rd8#', () => {
  const puzzle = FISCHER_SAMPLE_PUZZLES[0];

  const wrong = evaluatePuzzleMove(puzzle, puzzle.initialBoard, 0, 'd1', 'd5');
  assert.equal(wrong.outcome, 'wrong');
  assert.equal(wrong.nextStepIndex, 0);

  const solved = evaluatePuzzleMove(puzzle, puzzle.initialBoard, 0, 'd1', 'd8');
  assert.equal(solved.outcome, 'solved');
  assert.equal(solved.nextBoard.d8?.type, 'R');
  assert.equal(solved.nextBoard.d1, undefined);
});

test('puzzle 3 smothered mate solves with knight jump g5 -> f7', () => {
  const puzzle = FISCHER_SAMPLE_PUZZLES[2];
  const knightMoves = getLegalMovesForSquare(puzzle.initialBoard, 'g5');
  assert.ok(knightMoves.includes('f7'));
  const solved = evaluatePuzzleMove(puzzle, puzzle.initialBoard, 0, 'g5', 'f7');
  assert.equal(solved.outcome, 'solved');
});

test('puzzle 4 two-move queen sacrifice applies black reply then solves on Rxe8#', () => {
  const puzzle = FISCHER_SAMPLE_PUZZLES[3];

  const step1 = evaluatePuzzleMove(puzzle, puzzle.initialBoard, 0, 'e5', 'e8');
  assert.equal(step1.outcome, 'step_correct');
  assert.equal(step1.nextStepIndex, 1);
  assert.equal(step1.nextBoard.e8?.color, 'b');
  assert.equal(step1.nextBoard.e8?.type, 'R');
  assert.equal(step1.nextBoard.c8, undefined);

  const step2 = evaluatePuzzleMove(puzzle, step1.nextBoard, step1.nextStepIndex, 'e1', 'e8');
  assert.equal(step2.outcome, 'solved');
  assert.equal(step2.nextBoard.e8?.color, 'w');
  assert.equal(step2.nextBoard.e8?.type, 'R');
});
