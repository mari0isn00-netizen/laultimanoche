'use strict';

const assert = require('assert');
const Engine = require('../shared/mentiroso-engine');

const players = [
  { id:'p1', name:'Mario', connected:true },
  { id:'p2', name:'Adri', connected:true },
  { id:'p3', name:'Luna', connected:true },
  { id:'p4', name:'Nora', connected:true },
];

function total(game) {
  return Object.values(game.hands).flat().length + game.discardPile.length + game.outOfPlay.length;
}

function firstCard(game, playerId, predicate) {
  const id = game.hands[playerId].find(cardId => predicate(Engine.CardRegistry.getCard(cardId)));
  assert(id, `No card found for ${playerId}`);
  return id;
}

function settlePenalty(game) {
  assert.strictEqual(game.status, Engine.STATUS.PENALTY);
  Engine.advanceTurn(game);
  assert.strictEqual(total(game), 52);
}

function run() {
  const game = Engine.createGame(players, { rng:() => 0.42, gameId:'mentiroso_test' });
  assert.strictEqual(game.players.length, 4);
  assert.strictEqual(game.currentTargetRank, null);
  assert.strictEqual(total(game), 52);
  Engine.validateIntegrity(game);

  const active1 = game.currentPlayerId;
  const truthCard = game.hands[active1][0];
  const truthRank = Engine.CardRegistry.getCard(truthCard).rank;
  const challenger1 = game.order.find(id => id !== active1);
  const beforeTruthChallenger = game.hands[challenger1].length;
  Engine.playCards(game, active1, { cardIds:[truthCard], declaredRank:truthRank, declaredCount:1 });
  assert.strictEqual(game.currentTargetRank, truthRank);
  assert.strictEqual(game.status, Engine.STATUS.CHALLENGE);
  Engine.challenge(game, challenger1);
  assert.strictEqual(game.lastReveal.result, 'DECIA_LA_VERDAD');
  assert.strictEqual(game.hands[challenger1].length, beforeTruthChallenger + 1);
  assert.strictEqual(total(game), 52);
  settlePenalty(game);
  assert.strictEqual(game.currentTargetRank, null);

  const roundGame = Engine.createGame(players, { rng:() => 0.24, gameId:'mentiroso_round_test' });
  const opener = roundGame.currentPlayerId;
  const openerCard = roundGame.hands[opener][0];
  const openedRank = Engine.CardRegistry.getCard(openerCard).rank;
  Engine.playCards(roundGame, opener, { cardIds:[openerCard], declaredRank:openedRank, declaredCount:1 });
  Engine.closeChallengeWindow(roundGame);
  assert.strictEqual(roundGame.currentTargetRank, openedRank);
  const next = roundGame.currentPlayerId;
  const nextCard = roundGame.hands[next][0];
  const wrongRank = Engine.CardRegistry.RANKS.find(r => r.id !== openedRank).id;
  assert.throws(() => Engine.playCards(roundGame, next, { cardIds:[nextCard], declaredRank:wrongRank, declaredCount:1 }), /seguir la ronda actual/);
  Engine.playCards(roundGame, next, { cardIds:[nextCard], declaredRank:openedRank, declaredCount:1 });
  assert.strictEqual(roundGame.currentTargetRank, openedRank);

  const active2 = game.currentPlayerId;
  const lieCard = game.hands[active2][0];
  const lieRank = Engine.CardRegistry.getCard(lieCard).rank;
  const declaredLieRank = Engine.CardRegistry.RANKS.find(r => r.id !== lieRank).id;
  const beforeLieActive = game.hands[active2].length;
  const challenger2 = game.order.find(id => id !== active2);
  Engine.playCards(game, active2, { cardIds:[lieCard], declaredRank:declaredLieRank, declaredCount:1 });
  Engine.challenge(game, challenger2);
  assert.strictEqual(game.lastReveal.result, 'MENTIA');
  assert.strictEqual(game.hands[active2].length, beforeLieActive);
  assert.strictEqual(total(game), 52);
  settlePenalty(game);

  assert.throws(() => Engine.playCards(game, challenger2, { cardIds:[game.hands[challenger2][0]], declaredRank:game.currentTargetRank, declaredCount:1 }), /No es tu turno/);
  assert.throws(() => Engine.challenge(game, game.currentPlayerId), /Estado invalido|No puedes desafiar/);

  const winnerId = game.currentPlayerId;
  game.outOfPlay.push(...game.hands[winnerId].slice(1));
  game.hands[winnerId] = [game.hands[winnerId][0]];
  Engine.validateIntegrity(game);
  const finalCard = game.hands[winnerId][0];
  Engine.playCards(game, winnerId, { cardIds:[finalCard], declaredRank:Engine.CardRegistry.getCard(finalCard).rank, declaredCount:1 });
  Engine.closeChallengeWindow(game);
  assert.strictEqual(game.status, Engine.STATUS.END);
  assert.strictEqual(game.winnerId, winnerId);
  assert.strictEqual(total(game), 52);

  console.log('MENTIROSO_ENGINE_TEST_OK');
}

run();
