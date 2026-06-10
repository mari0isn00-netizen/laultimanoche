'use strict';

const { CardRegistry } = require('./mentiroso-card-registry');

const STATUS = {
  SETUP:'MENTIROSO_SETUP',
  DEALING:'MENTIROSO_DEALING',
  TURN:'MENTIROSO_TURN',
  CHALLENGE:'MENTIROSO_CHALLENGE_WINDOW',
  REVEAL:'MENTIROSO_REVEAL',
  PENALTY:'MENTIROSO_PENALTY',
  NEXT_TURN:'MENTIROSO_NEXT_TURN',
  END:'MENTIROSO_GAME_END',
};

const CHALLENGE_MS = 12000;
const PENALTY_MS = 3500;

function engineError(message, status=400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function shuffle(list, rng=Math.random) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function rankAt(round) {
  return CardRegistry.RANKS[(Math.max(0, Number(round) || 0)) % CardRegistry.RANKS.length];
}

function playerName(game, id) {
  return game.players.find(p => p.id === id)?.name || 'Jugador';
}

function currentPlayer(game) {
  return game.players.find(p => p.id === game.currentPlayerId) || null;
}

function createGame(players, opts={}) {
  const livePlayers = players.map(p => ({
    id:p.id,
    name:p.name || 'Jugador',
    cardsRemaining:0,
    connected:p.connected !== false,
    eliminated:false,
  }));
  if (livePlayers.length < 3) throw engineError('El Mentiroso necesita al menos 3 jugadores conectados.');

  const order = shuffle(livePlayers.map(p => p.id), opts.rng);
  const deck = shuffle(CardRegistry.createDeck().map(card => card.id), opts.rng);
  const perPlayer = Math.floor(deck.length / order.length);
  const dealtCount = perPlayer * order.length;
  const hands = {};
  order.forEach((id, idx) => {
    hands[id] = deck.slice(idx * perPlayer, (idx + 1) * perPlayer);
  });
  livePlayers.forEach(p => { p.cardsRemaining = hands[p.id]?.length || 0; });

  const round = 0;
  const game = {
    type:'mentiroso',
    gameId:opts.gameId || `mentiroso_${Date.now()}`,
    status:STATUS.TURN,
    phase:STATUS.TURN,
    players:livePlayers,
    order,
    deck,
    hands,
    outOfPlay:deck.slice(dealtCount),
    discardPile:[],
    currentPlayerId:order[0],
    currentPlayerIndex:0,
    currentTargetRank:opts.targetRank || null,
    currentDeclaration:null,
    lastPlayedCards:[],
    challengeWindowEndsAt:null,
    challengerId:null,
    challengeResolved:false,
    penaltyApplied:false,
    round,
    logs:[],
    winnerId:null,
    payoutApplied:false,
    paused:false,
    lastReveal:null,
    placements:[],
    createdAt:Date.now(),
    cardBackImage:CardRegistry.CARD_BACK_IMAGE,
  };
  log(game, `Baraja repartida: ${perPlayer} cartas por jugador.`);
  log(game, 'Primera ronda: el jugador inicial elige que cartas se declaran.');
  validateIntegrity(game);
  return game;
}

function rankLabel(rankId, singular=false) {
  const rank = CardRegistry.getRank(rankId) || CardRegistry.RANKS[0];
  return singular ? rank.label : rank.plural;
}

function log(game, text) {
  game.logs = [{ ts:Date.now(), text }, ...(game.logs || [])].slice(0, 80);
}

function cardId(card) {
  if (typeof card === 'string') return card;
  if (card && typeof card.id === 'string') return card.id;
  return String(card);
}

function cardIds(cards) {
  return Array.isArray(cards) ? cards.map(cardId) : [];
}

function normalize(game, livePlayers=[]) {
  if (!game || game.type !== 'mentiroso') throw engineError('No hay partida de El Mentiroso activa.');
  game.status = game.status || game.phase || STATUS.TURN;
  game.phase = game.status;
  game.players = Array.isArray(game.players) ? game.players : [];
  game.order = Array.isArray(game.order) ? game.order : game.players.map(p => p.id);
  if (!game.hands || typeof game.hands !== 'object') game.hands = {};
  game.players.forEach(p => {
    if (!Array.isArray(game.hands[p.id]) && Array.isArray(p.hand)) {
      game.hands[p.id] = cardIds(p.hand);
    }
  });
  Object.keys(game.hands).forEach(id => { game.hands[id] = cardIds(game.hands[id]); });
  game.deck = Array.isArray(game.deck) ? cardIds(game.deck) : CardRegistry.createDeck().map(c => c.id);
  game.discardPile = cardIds(Array.isArray(game.discardPile) ? game.discardPile : game.pile);
  game.outOfPlay = cardIds(game.outOfPlay);
  game.lastPlayedCards = cardIds(Array.isArray(game.lastPlayedCards) ? game.lastPlayedCards : game.currentPlay?.cardIds);
  game.logs = Array.isArray(game.logs) ? game.logs.slice(0, 80) : [];
  game.round = Math.max(0, Number(game.round ?? game.roundIndex) || 0);
  if (!game.currentTargetRank && game.roundRank && CardRegistry.getRank(game.roundRank)) game.currentTargetRank = game.roundRank;
  if (!game.currentPlayerId && game.currentTurn) game.currentPlayerId = game.currentTurn;
  if (game.currentPlayerIndex == null && game.currentTurnIdx != null) game.currentPlayerIndex = game.currentTurnIdx;
  if (!game.currentDeclaration && game.currentPlay) {
    game.currentDeclaration = {
      playerId:game.currentPlay.playerId,
      playerName:game.currentPlay.playerName || playerName(game, game.currentPlay.playerId),
      declaredRank:game.currentPlay.declaredRank || game.roundRank || game.currentTargetRank,
      declaredRankLabel:game.currentPlay.declaredRankLabel,
      declaredCount:game.currentPlay.count || game.currentPlay.declaredCount || game.lastPlayedCards.length,
      text:game.currentPlay.declared || game.currentPlay.text,
      at:game.currentPlay.playedAt || game.currentPlay.at || Date.now(),
    };
  }
  if (!game.challengeWindowEndsAt && game.challengeEndsAt) game.challengeWindowEndsAt = game.challengeEndsAt;
  if (!game.challengerId && game.challenge?.challengerId) game.challengerId = game.challenge.challengerId;
  if (!game.winnerId && game.winner?.id) game.winnerId = game.winner.id;
  if (game.payoutApplied == null && game.payoutsApplied != null) game.payoutApplied = !!game.payoutsApplied;
  if (!game.cardBackImage) game.cardBackImage = CardRegistry.CARD_BACK_IMAGE;

  const liveById = new Map(livePlayers.map(p => [p.id, p]));
  game.players.forEach(p => {
    const live = liveById.get(p.id);
    p.name = live?.name || p.name || 'Jugador';
    p.connected = live ? !!live.connected : !!p.connected;
    p.eliminated = !!p.eliminated;
    if (!Array.isArray(game.hands[p.id])) game.hands[p.id] = [];
    p.cardsRemaining = game.hands[p.id].length;
  });
  game.order = game.order.filter(id => game.players.some(p => p.id === id));
  if (!game.order.length) game.order = game.players.map(p => p.id);
  if (!game.currentPlayerId || !game.order.includes(game.currentPlayerId)) {
    game.currentPlayerIndex = 0;
    game.currentPlayerId = game.order[0] || null;
  } else {
    game.currentPlayerIndex = game.order.indexOf(game.currentPlayerId);
  }
  validateIntegrity(game);
  return game;
}

function allCardIds(game) {
  return [
    ...Object.values(game.hands || {}).flat(),
    ...(game.discardPile || []),
    ...(game.outOfPlay || []),
  ];
}

function validateIntegrity(game) {
  const ids = allCardIds(game);
  const seen = new Set();
  ids.forEach(id => {
    if (!CardRegistry.getCard(id)) throw engineError(`Carta desconocida: ${id}.`);
    if (seen.has(id)) throw engineError(`Carta duplicada detectada: ${id}.`);
    seen.add(id);
  });
  if (seen.size !== 52) throw engineError(`Integridad rota: el sistema conserva ${seen.size}/52 cartas.`);
  game.players.forEach(p => { p.cardsRemaining = (game.hands[p.id] || []).length; });
  return true;
}

function requireStatus(game, allowed) {
  if (!allowed.includes(game.status)) throw engineError(`Estado invalido: ${game.status}.`);
}

function playCards(game, playerId, payload={}) {
  normalize(game);
  if (game.paused) throw engineError('La partida esta pausada.');
  requireStatus(game, [STATUS.TURN]);
  if (game.currentPlayerId !== playerId) throw engineError('No es tu turno.', 403);
  const hand = game.hands[playerId] || [];
  const cardIds = Array.isArray(payload.cardIds) ? payload.cardIds.map(String) : [];
  if (!cardIds.length) throw engineError('No puedes confirmar sin cartas seleccionadas.');
  if (new Set(cardIds).size !== cardIds.length) throw engineError('No puedes jugar cartas duplicadas.');
  const isRoundOpener = !game.discardPile.length && !game.currentDeclaration;
  const declaredRank = String(payload.declaredRank || game.currentTargetRank || '');
  if (!CardRegistry.getRank(declaredRank)) throw engineError('Elige que cartas se declaran en esta ronda.');
  if (isRoundOpener) {
    game.currentTargetRank = declaredRank;
    game.roundRank = declaredRank;
    log(game, `Nueva ronda: se declaran ${rankLabel(declaredRank)}.`);
  } else if (declaredRank !== game.currentTargetRank) {
    throw engineError(`La declaracion debe seguir la ronda actual: ${rankLabel(game.currentTargetRank)}.`);
  }
  const declaredCount = Math.floor(Number(payload.declaredCount ?? payload.count ?? cardIds.length));
  if (declaredCount <= 0) throw engineError('No se puede declarar 0 cartas.');
  if (declaredCount !== cardIds.length) throw engineError('La cantidad declarada debe coincidir con las cartas seleccionadas.');
  cardIds.forEach(id => {
    if (!hand.includes(id)) throw engineError('No puedes jugar cartas que no tienes.');
  });

  game.hands[playerId] = hand.filter(id => !cardIds.includes(id));
  game.discardPile.push(...cardIds);
  game.lastPlayedCards = cardIds.slice();
  game.currentDeclaration = {
    playerId,
    playerName:playerName(game, playerId),
    declaredRank,
    declaredRankLabel:rankLabel(declaredRank),
    declaredCount,
    text:`${declaredCount} ${declaredCount === 1 ? rankLabel(declaredRank, true) : rankLabel(declaredRank)}`,
    at:Date.now(),
  };
  game.challengeWindowEndsAt = Date.now() + CHALLENGE_MS;
  game.challengerId = null;
  game.challengeResolved = false;
  game.penaltyApplied = false;
  game.lastReveal = null;
  game.status = STATUS.CHALLENGE;
  game.phase = game.status;
  log(game, `${playerName(game, playerId)} declara ${game.currentDeclaration.text}.`);
  validateIntegrity(game);
  return game;
}

function closeChallengeWindow(game) {
  normalize(game);
  if (game.paused) throw engineError('La partida esta pausada.');
  requireStatus(game, [STATUS.CHALLENGE]);
  if (game.challengerId) throw engineError('Hay un desafio pendiente.');
  game.challengeWindowEndsAt = null;
  log(game, 'Nadie desafia. Las cartas quedan ocultas.');
  if ((game.hands[game.currentPlayerId] || []).length === 0) return finishGame(game, game.currentPlayerId);
  game.status = STATUS.NEXT_TURN;
  game.phase = game.status;
  return advanceTurn(game);
}

function challenge(game, challengerId) {
  normalize(game);
  if (game.paused) throw engineError('La partida esta pausada.');
  requireStatus(game, [STATUS.CHALLENGE]);
  if (game.currentPlayerId === challengerId) throw engineError('No puedes desafiar si eres el jugador activo.', 403);
  if (game.challengerId) throw engineError('No se puede desafiar dos veces.');
  if (game.challengeWindowEndsAt && Date.now() > game.challengeWindowEndsAt) throw engineError('No se puede desafiar fuera de ventana.');
  if (!game.players.some(p => p.id === challengerId)) throw engineError('Ese jugador no participa.');
  game.challengerId = challengerId;
  game.status = STATUS.REVEAL;
  game.phase = game.status;
  log(game, `${playerName(game, challengerId)} ha dicho MENTIROSO.`);
  return revealAndPenalize(game);
}

function revealAndPenalize(game) {
  normalize(game);
  requireStatus(game, [STATUS.REVEAL]);
  if (!game.currentDeclaration || !game.lastPlayedCards.length) throw engineError('No hay cartas que revelar.');
  if (game.penaltyApplied) throw engineError('No se puede aplicar penalizacion dos veces.');
  const wasLie = game.lastPlayedCards.some(id => CardRegistry.getCard(id)?.rank !== game.currentDeclaration.declaredRank);
  const penaltyTargetId = wasLie ? game.currentDeclaration.playerId : game.challengerId;
  if (!penaltyTargetId) throw engineError('No hay jugador penalizado.');
  game.hands[penaltyTargetId].push(...game.discardPile);
  const penaltyCards = game.discardPile.length;
  game.discardPile = [];
  game.currentTargetRank = null;
  game.roundRank = null;
  game.penaltyApplied = true;
  game.challengeResolved = true;
  game.challengeWindowEndsAt = null;
  game.lastReveal = {
    id:`reveal_${Date.now()}`,
    challengerId:game.challengerId,
    challengerName:playerName(game, game.challengerId),
    targetId:game.currentDeclaration.playerId,
    targetName:playerName(game, game.currentDeclaration.playerId),
    declared:game.currentDeclaration.text,
    declaredRank:game.currentDeclaration.declaredRank,
    declaredCount:game.currentDeclaration.declaredCount,
    revealedCards:game.lastPlayedCards.map(id => CardRegistry.cardPublic(id)),
    wasLie,
    result:wasLie ? 'MENTIA' : 'DECIA_LA_VERDAD',
    penaltyTargetId,
    penaltyTargetName:playerName(game, penaltyTargetId),
    penaltyCards,
    at:Date.now(),
  };
  game.status = STATUS.PENALTY;
  game.phase = game.status;
  log(game, wasLie ? 'MENTIA. El jugador activo recibe todo el monton.' : 'DECIA LA VERDAD. El acusador recibe todo el monton.');
  validateIntegrity(game);
  return game;
}

function advanceTurn(game) {
  normalize(game);
  requireStatus(game, [STATUS.NEXT_TURN, STATUS.PENALTY]);
  if (game.winnerId) return finishGame(game, game.winnerId);
  const zero = game.players.find(p => (game.hands[p.id] || []).length === 0);
  if (zero) return finishGame(game, zero.id);
  let guard = 0;
  do {
    game.currentPlayerIndex = (game.currentPlayerIndex + 1) % game.order.length;
    game.currentPlayerId = game.order[game.currentPlayerIndex];
    guard++;
  } while ((game.hands[game.currentPlayerId] || []).length === 0 && guard <= game.order.length);
  if (!game.discardPile.length) {
    game.round += 1;
    game.currentTargetRank = null;
    game.roundRank = null;
  }
  game.currentDeclaration = null;
  game.lastPlayedCards = [];
  game.challengerId = null;
  game.challengeResolved = false;
  game.penaltyApplied = false;
  game.challengeWindowEndsAt = null;
  game.status = STATUS.TURN;
  game.phase = game.status;
  log(game, game.currentTargetRank
    ? `Turno de ${playerName(game, game.currentPlayerId)}. Se siguen declarando ${rankLabel(game.currentTargetRank)}.`
    : `Turno de ${playerName(game, game.currentPlayerId)}. Elige que cartas se declaran.`);
  validateIntegrity(game);
  return game;
}

function finishGame(game, winnerId) {
  normalize(game);
  if (!winnerId || (game.hands[winnerId] || []).length !== 0) throw engineError('No se puede terminar sin un jugador con 0 cartas.');
  game.winnerId = winnerId;
  game.status = STATUS.END;
  game.phase = game.status;
  game.placements = standings(game);
  log(game, `Ganador: ${playerName(game, winnerId)}.`);
  validateIntegrity(game);
  return game;
}

function standings(game) {
  return game.players
    .map(p => ({ id:p.id, name:p.name, cards:(game.hands[p.id] || []).length }))
    .sort((a,b) => a.cards - b.cards);
}

function pause(game) {
  normalize(game);
  if (!game.paused) {
    game.paused = true;
    if (game.challengeWindowEndsAt) {
      game.pausedRemaining = Math.max(0, game.challengeWindowEndsAt - Date.now());
      game.challengeWindowEndsAt = null;
    }
  }
  return game;
}

function resume(game) {
  normalize(game);
  if (game.paused) {
    game.paused = false;
    if (game.status === STATUS.CHALLENGE && game.pausedRemaining != null) {
      game.challengeWindowEndsAt = Date.now() + Math.max(500, game.pausedRemaining);
    }
    game.pausedRemaining = null;
  }
  return game;
}

function publicState(game) {
  normalize(game);
  const target = CardRegistry.getRank(game.currentTargetRank);
  const ranks = CardRegistry.RANKS.map(rank => ({
    id:rank.id,
    label:rank.label,
    plural:rank.plural,
  }));
  return {
    type:'mentiroso',
    gameId:game.gameId,
    status:game.status,
    phase:game.status,
    players:undefined,
    order:game.order.map(id => {
      const p = game.players.find(row => row.id === id);
      return { id, name:p?.name || playerName(game, id), cards:(game.hands[id] || []).length, connected:!!p?.connected, eliminated:!!p?.eliminated };
    }),
    currentPlayerId:game.currentPlayerId,
    currentPlayerName:playerName(game, game.currentPlayerId),
    currentTurn:game.currentPlayerId,
    currentTurnName:playerName(game, game.currentPlayerId),
    currentTargetRank:game.currentTargetRank,
    canChooseRoundRank:!game.currentTargetRank && game.status === STATUS.TURN,
    availableRanks:ranks,
    roundRank:game.currentTargetRank,
    roundLabel:target?.plural || 'Por declarar',
    roundSingular:target?.label || 'Por declarar',
    round:game.round,
    currentDeclaration:game.currentDeclaration,
    currentPlay:game.currentDeclaration ? {
      playerId:game.currentDeclaration.playerId,
      playerName:game.currentDeclaration.playerName,
      declared:game.currentDeclaration.text,
      declaredRank:game.currentDeclaration.declaredRank,
      declaredRankLabel:game.currentDeclaration.declaredRankLabel,
      count:game.currentDeclaration.declaredCount,
      playedAt:game.currentDeclaration.at,
    } : null,
    discardPileCount:game.discardPile.length,
    pileSize:game.discardPile.length,
    challengeWindowEndsAt:game.challengeWindowEndsAt,
    challengeEndsAt:game.challengeWindowEndsAt,
    challengerId:game.challengerId,
    challenge:game.challengerId ? {
      challengerId:game.challengerId,
      challengerName:playerName(game, game.challengerId),
      targetId:game.currentDeclaration?.playerId,
      targetName:playerName(game, game.currentDeclaration?.playerId),
      resolved:game.challengeResolved,
    } : null,
    lastReveal:game.lastReveal,
    winnerId:game.winnerId,
    winner:game.winnerId ? { id:game.winnerId, name:playerName(game, game.winnerId), cards:0 } : null,
    placements:game.placements || [],
    payoutApplied:!!game.payoutApplied,
    payoutsApplied:!!game.payoutApplied,
    logs:(game.logs || []).slice(0, 12),
    paused:!!game.paused,
    cardBackImage:game.cardBackImage || CardRegistry.CARD_BACK_IMAGE,
    nextSafeAction:nextSafeAction(game).label,
    nextSafeActionId:nextSafeAction(game).action,
  };
}

function privateState(game, playerId) {
  const pub = publicState(game);
  const isCurrent = game.currentPlayerId === playerId;
  return {
    ...pub,
    myId:playerId,
    isCurrent,
    canPlay:isCurrent && game.status === STATUS.TURN && !game.paused,
    canChallenge:!isCurrent && game.status === STATUS.CHALLENGE && !game.challengerId && !game.paused,
    myCards:(game.hands[playerId] || []).length,
    hand:(game.hands[playerId] || []).map(id => CardRegistry.cardPublic(id)),
  };
}

function nextSafeAction(game) {
  if (game.paused) return { action:'resume', label:'Reanudar' };
  if (game.status === STATUS.CHALLENGE) return { action:'close_window', label:'Cerrar ventana' };
  if (game.status === STATUS.PENALTY) return { action:'next_turn', label:'Siguiente turno' };
  if (game.status === STATUS.END) return { action:'results', label:'Resultados' };
  return { action:'wait', label:'Esperando jugadores' };
}

module.exports = {
  STATUS,
  CHALLENGE_MS,
  PENALTY_MS,
  createGame,
  normalize,
  validateIntegrity,
  playCards,
  closeChallengeWindow,
  challenge,
  revealAndPenalize,
  advanceTurn,
  finishGame,
  pause,
  resume,
  publicState,
  privateState,
  standings,
  rankLabel,
  CardRegistry,
};
