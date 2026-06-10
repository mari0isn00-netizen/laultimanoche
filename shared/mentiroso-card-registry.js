'use strict';

const RANKS = [
  { id:'A', label:'As', plural:'Ases' },
  { id:'2', label:'2', plural:'2' },
  { id:'3', label:'3', plural:'3' },
  { id:'4', label:'4', plural:'4' },
  { id:'5', label:'5', plural:'5' },
  { id:'6', label:'6', plural:'6' },
  { id:'7', label:'7', plural:'7' },
  { id:'8', label:'8', plural:'8' },
  { id:'9', label:'9', plural:'9' },
  { id:'10', label:'10', plural:'10' },
  { id:'J', label:'Jota', plural:'Jotas' },
  { id:'Q', label:'Reina', plural:'Reinas' },
  { id:'K', label:'Rey', plural:'Reyes' },
];

const SUITS = [
  { id:'S', label:'Picas' },
  { id:'H', label:'Corazones' },
  { id:'D', label:'Diamantes' },
  { id:'C', label:'Treboles' },
];

const CARD_BACK_IMAGE = '/assets/cards/BACK_BLUE.png';

function createDeck() {
  return SUITS.flatMap(suit => RANKS.map(rank => ({
    id:`${rank.id}${suit.id}`,
    rank:rank.id,
    rankLabel:rank.label,
    rankPlural:rank.plural,
    suit:suit.id,
    suitLabel:suit.label,
    image:`/assets/cards/${rank.id}${suit.id}.png`,
  })));
}

const cardsById = Object.fromEntries(createDeck().map(card => [card.id, card]));
const ranksById = Object.fromEntries(RANKS.map(rank => [rank.id, rank]));

const CardRegistry = {
  RANKS,
  SUITS,
  CARD_BACK_IMAGE,
  createDeck,
  getCard(id) {
    return cardsById[id] || null;
  },
  getRank(id) {
    return ranksById[id] || null;
  },
  cardPublic(card) {
    const full = typeof card === 'string' ? cardsById[card] : card;
    return full ? {
      id:full.id,
      rank:full.rank,
      suit:full.suit,
      image:full.image,
      rankLabel:full.rankLabel,
      rankPlural:full.rankPlural,
      suitLabel:full.suitLabel,
    } : null;
  },
};

module.exports = { CardRegistry };
