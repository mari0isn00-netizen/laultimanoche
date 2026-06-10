// server.js — La Última Noche · Backend Central
'use strict';

require('dotenv').config({ quiet:true });

const express = require('express');
const { WebSocketServer } = require('ws');
const http = require('http');
const QRCode = require('qrcode');
const os = require('os');
const path = require('path');
const fs = require('fs/promises');
const MentirosoEngine = require('./shared/mentiroso-engine');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

app.use((req, res, next) => {
  const origin = req.headers.origin;
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,x-admin');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use(express.json());
app.get('/favicon.ico', (req, res) => res.status(204).end());
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.static(__dirname));

// Rutas SPA
app.get('/mobile', (req, res) => res.sendFile(path.join(__dirname, 'mobile/index.html'), err => {
  if (err) res.sendFile(path.join(__dirname, 'mobile.html'));
}));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'admin/index.html'), err => {
  if (err) res.sendFile(path.join(__dirname, 'admin.html'));
}));
app.get('/tv', (req, res) => res.sendFile(path.join(__dirname, 'tv.html')));
app.get('/camera', (req, res) => res.status(410).send('Plano Secuencia cancelado'));

// ═══════════════════════════════════════════════════════════
// CONFIGURACIÓN
// ═══════════════════════════════════════════════════════════
const PORT = parseInt(process.env.PORT || '3000', 10);
const ADMIN_PASSWORD = process.env.ADMIN_PW || process.env.ADMIN_PASSWORD || 'lun2026';
const TEAM_ORDER = ['rojo', 'azul', 'amarillo', 'verde'];
const VOTE_OPTION_COUNT = 3;

const GAMES_CATALOG = [
  { id:'impostor',    name:'EL IMPOSTOR',     color:'#b5443a', tag:'uno miente entre vosotros',         final:false },
  { id:'pintamonas',  name:'EL PINTAMONAS',   color:'#ff4f93', tag:'dibuja y que lo adivinen',           final:false },
  { id:'contrabando', name:'CONTRABANDO',     color:'#c08a3e', tag:'pasa la mercancía sin que te pillen',final:false },
  { id:'mentiroso',   name:'EL MENTIROSO',    color:'#aec53a', tag:'farol o verdad',                     final:false },
  { id:'caso',        name:'CASO CERRADO',    color:'#e8be3e', tag:'un juicio, una única verdad',         final:false },
  { id:'examen',      name:'ÚLTIMO EXAMEN',   color:'#3a86ff', tag:'el examen final de la noche',         final:true },
];

const FLOW = {
  STANDBY:      { allowedNext: ['JOIN_SESSION', 'AWARDS', 'SHOWCASE'] },
  JOIN_SESSION: { allowedNext: ['HUB', 'STANDBY'] },
  HUB:          { allowedNext: ['VOTING', 'TEAM_REVEAL', 'GAME_INTRO', 'AWARDS', 'SHOWCASE', 'STANDBY'] },
  VOTING:       { allowedNext: ['HUB', 'GAME_INTRO', 'STANDBY'] },
  TEAM_REVEAL:  { allowedNext: ['GAME_INTRO', 'HUB', 'STANDBY'] },
  GAME_INTRO:   { allowedNext: ['GAME_ACTIVE', 'HUB', 'STANDBY'] },
  GAME_ACTIVE:  { allowedNext: ['RESULTS', 'HUB', 'STANDBY'] },
  RESULTS:      { allowedNext: ['HUB', 'RANKING', 'STANDBY'] },
  RANKING:      { allowedNext: ['HUB', 'AWARDS', 'STANDBY'] },
  AWARDS:       { allowedNext: ['SHOWCASE', 'HUB', 'STANDBY'] },
  SHOWCASE:     { allowedNext: ['HUB', 'STANDBY'] },
};

const PHASE_ALIASES = {
  LOBBY: 'HUB',
  GAME: 'GAME_ACTIVE',
  LOADING: 'GAME_INTRO',
  VOTING_RESULT: 'GAME_INTRO',
  FINAL: 'AWARDS',
};

const IMPOSTOR_PAIRS = [
  ['pizza','hamburguesa'],['guitarra','batería'],['playa','montaña'],
  ['castillo','palacio'],['cohete','avión'],['pulpo','calamar'],
  ['nube','niebla'],['volcán','terremoto'],['dinosaurio','dragón'],
  ['mariposa','abeja'],['faro','farola'],['espejo','ventana'],
  ['sombrero','gorra'],['barco','yate'],['piano','órgano'],
];

const IMPOSTOR_STATUSES = [
  'IMPOSTOR_LOBBY','IMPOSTOR_GENERATING','IMPOSTOR_ROLE_REVEAL','IMPOSTOR_TURN_BRIEF',
  'IMPOSTOR_TURN_ACTIVE','IMPOSTOR_TURN_RESULT','IMPOSTOR_DISCUSSION','IMPOSTOR_VOTING',
  'IMPOSTOR_VOTE_RESULTS','IMPOSTOR_ELIMINATION','IMPOSTOR_CHECK_WIN','IMPOSTOR_ROUND_END',
  'IMPOSTOR_GAME_END',
];

const IMPOSTOR_FLOW = {
  IMPOSTOR_LOBBY: ['IMPOSTOR_GENERATING','IMPOSTOR_ROLE_REVEAL','IMPOSTOR_GAME_END'],
  IMPOSTOR_GENERATING: ['IMPOSTOR_ROLE_REVEAL','IMPOSTOR_LOBBY'],
  IMPOSTOR_ROLE_REVEAL: ['IMPOSTOR_TURN_BRIEF'],
  IMPOSTOR_TURN_BRIEF: ['IMPOSTOR_TURN_ACTIVE'],
  IMPOSTOR_TURN_ACTIVE: ['IMPOSTOR_TURN_RESULT'],
  IMPOSTOR_TURN_RESULT: ['IMPOSTOR_TURN_BRIEF','IMPOSTOR_DISCUSSION'],
  IMPOSTOR_DISCUSSION: ['IMPOSTOR_VOTING'],
  IMPOSTOR_VOTING: ['IMPOSTOR_VOTE_RESULTS'],
  IMPOSTOR_VOTE_RESULTS: ['IMPOSTOR_VOTING','IMPOSTOR_ELIMINATION','IMPOSTOR_CHECK_WIN'],
  IMPOSTOR_ELIMINATION: ['IMPOSTOR_CHECK_WIN'],
  IMPOSTOR_CHECK_WIN: ['IMPOSTOR_ROUND_END','IMPOSTOR_GAME_END'],
  IMPOSTOR_ROUND_END: ['IMPOSTOR_TURN_BRIEF'],
  IMPOSTOR_GAME_END: [],
};

const IMPOSTOR_SECONDS = {
  IMPOSTOR_GENERATING: 4,
  IMPOSTOR_ROLE_REVEAL: 8,
  IMPOSTOR_TURN_BRIEF: 6,
  IMPOSTOR_TURN_ACTIVE: 15,
  IMPOSTOR_TURN_RESULT: 5,
  IMPOSTOR_DISCUSSION: 90,
  IMPOSTOR_VOTING: 45,
  IMPOSTOR_TIEBREAK: 30,
  IMPOSTOR_VOTE_RESULTS: 8,
  IMPOSTOR_ELIMINATION: 9,
  IMPOSTOR_CHECK_WIN: 5,
  IMPOSTOR_ROUND_END: 7,
  IMPOSTOR_GAME_END: 16,
};
const IMPOSTOR_MIN_DISCUSSION_MS = 12000;

const IMPOSTOR_WORD_BANK = [
  { word:'Tinder', hint:'Fuego', difficulty:'media', category:'apps' },
  { word:'Piscina', hint:'Verano', difficulty:'facil', category:'verano' },
  { word:'Examen', hint:'Nervios', difficulty:'facil', category:'instituto' },
  { word:'Instagram', hint:'Filtro', difficulty:'facil', category:'redes' },
  { word:'Netflix', hint:'Sofa', difficulty:'media', category:'cultura' },
  { word:'Graduacion', hint:'Final', difficulty:'facil', category:'evento' },
  { word:'Mentira', hint:'Secreto', difficulty:'media', category:'juego' },
  { word:'Barbacoa', hint:'Humo', difficulty:'facil', category:'campo' },
  { word:'Discoteca', hint:'Pulsera', difficulty:'media', category:'noche' },
  { word:'WhatsApp', hint:'Ultima hora', difficulty:'facil', category:'apps' },
  { word:'TikTok', hint:'Baile', difficulty:'facil', category:'redes' },
  { word:'Spotify', hint:'Playlist', difficulty:'facil', category:'musica' },
  { word:'YouTube', hint:'Miniatura', difficulty:'facil', category:'redes' },
  { word:'BeReal', hint:'Momento', difficulty:'media', category:'redes' },
  { word:'Twitter', hint:'Hilo', difficulty:'media', category:'redes' },
  { word:'Discord', hint:'Canal', difficulty:'media', category:'apps' },
  { word:'Uber', hint:'Ruta', difficulty:'facil', category:'apps' },
  { word:'Glovo', hint:'Bolsa', difficulty:'facil', category:'apps' },
  { word:'Amazon', hint:'Caja', difficulty:'facil', category:'apps' },
  { word:'Google', hint:'Pregunta', difficulty:'facil', category:'internet' },
  { word:'Selectividad', hint:'Junio', difficulty:'media', category:'instituto' },
  { word:'Chuleta', hint:'Manga', difficulty:'media', category:'instituto' },
  { word:'Recreo', hint:'Patio', difficulty:'facil', category:'instituto' },
  { word:'Excursion', hint:'Autobus', difficulty:'facil', category:'instituto' },
  { word:'Tutor', hint:'Despacho', difficulty:'media', category:'instituto' },
  { word:'Pizarra', hint:'Tiza', difficulty:'facil', category:'instituto' },
  { word:'Mochila', hint:'Peso', difficulty:'facil', category:'instituto' },
  { word:'Taquilla', hint:'Candado', difficulty:'media', category:'instituto' },
  { word:'Apuntes', hint:'Margen', difficulty:'media', category:'instituto' },
  { word:'Castigo', hint:'Silencio', difficulty:'media', category:'instituto' },
  { word:'Botellon', hint:'Plaza', difficulty:'media', category:'noche' },
  { word:'After', hint:'Amanecer', difficulty:'media', category:'noche' },
  { word:'Karaoke', hint:'Microfono', difficulty:'facil', category:'noche' },
  { word:'Concierto', hint:'Pulsera', difficulty:'facil', category:'noche' },
  { word:'Festival', hint:'Barro', difficulty:'media', category:'noche' },
  { word:'Cumpleanos', hint:'Vela', difficulty:'facil', category:'evento' },
  { word:'Boda', hint:'Arroz', difficulty:'media', category:'evento' },
  { word:'Nochevieja', hint:'Uvas', difficulty:'facil', category:'evento' },
  { word:'Carnaval', hint:'Mascara', difficulty:'facil', category:'evento' },
  { word:'Navidad', hint:'Guirnalda', difficulty:'facil', category:'evento' },
  { word:'Paella', hint:'Domingo', difficulty:'facil', category:'comida' },
  { word:'Croquetas', hint:'Abuela', difficulty:'facil', category:'comida' },
  { word:'Tortilla', hint:'Debate', difficulty:'media', category:'comida' },
  { word:'Pizza', hint:'Caja', difficulty:'facil', category:'comida' },
  { word:'Sushi', hint:'Palillos', difficulty:'facil', category:'comida' },
  { word:'Helado', hint:'Cucurucho', difficulty:'facil', category:'comida' },
  { word:'Cafe', hint:'Manana', difficulty:'facil', category:'comida' },
  { word:'Ketchup', hint:'Rojo', difficulty:'facil', category:'comida' },
  { word:'Aceituna', hint:'Hueso', difficulty:'media', category:'comida' },
  { word:'Palomitas', hint:'Butaca', difficulty:'facil', category:'comida' },
  { word:'Playa', hint:'Toalla', difficulty:'facil', category:'verano' },
  { word:'Chiringuito', hint:'Sombrilla', difficulty:'media', category:'verano' },
  { word:'Crema solar', hint:'Nariz', difficulty:'media', category:'verano' },
  { word:'Camping', hint:'Linterna', difficulty:'facil', category:'verano' },
  { word:'Maleta', hint:'Ruedas', difficulty:'facil', category:'viaje' },
  { word:'Avion', hint:'Turbina', difficulty:'facil', category:'viaje' },
  { word:'Tren', hint:'Anden', difficulty:'facil', category:'viaje' },
  { word:'Hotel', hint:'Recepcion', difficulty:'facil', category:'viaje' },
  { word:'Pasaporte', hint:'Frontera', difficulty:'media', category:'viaje' },
  { word:'Mapa', hint:'Norte', difficulty:'media', category:'viaje' },
  { word:'Mando', hint:'Pilas', difficulty:'facil', category:'casa' },
  { word:'Sofa', hint:'Siesta', difficulty:'facil', category:'casa' },
  { word:'Nevera', hint:'Iman', difficulty:'facil', category:'casa' },
  { word:'Ducha', hint:'Vapor', difficulty:'facil', category:'casa' },
  { word:'Espejo', hint:'Reflejo', difficulty:'facil', category:'casa' },
  { word:'Lavadora', hint:'Tambor', difficulty:'media', category:'casa' },
  { word:'Ascensor', hint:'Piso', difficulty:'facil', category:'ciudad' },
  { word:'Semaforo', hint:'Espera', difficulty:'facil', category:'ciudad' },
  { word:'Metro', hint:'Tunel', difficulty:'facil', category:'ciudad' },
  { word:'Taxi', hint:'Taximetro', difficulty:'media', category:'ciudad' },
  { word:'Biblioteca', hint:'Susurro', difficulty:'facil', category:'ciudad' },
  { word:'Museo', hint:'Marco', difficulty:'media', category:'ciudad' },
  { word:'Hospital', hint:'Pulsera', difficulty:'media', category:'ciudad' },
  { word:'Farmacia', hint:'Turno', difficulty:'media', category:'ciudad' },
  { word:'Banco', hint:'Firma', difficulty:'media', category:'ciudad' },
  { word:'Supermercado', hint:'Carrito', difficulty:'facil', category:'ciudad' },
  { word:'Gimnasio', hint:'Espejo', difficulty:'facil', category:'actividad' },
  { word:'Futbol', hint:'Cesped', difficulty:'facil', category:'deporte' },
  { word:'Tenis', hint:'Red', difficulty:'facil', category:'deporte' },
  { word:'Padel', hint:'Cristal', difficulty:'facil', category:'deporte' },
  { word:'Baloncesto', hint:'Bote', difficulty:'facil', category:'deporte' },
  { word:'Piscinazo', hint:'Cloro', difficulty:'media', category:'deporte' },
  { word:'Ajedrez', hint:'Rey', difficulty:'media', category:'juego' },
  { word:'Cartas', hint:'As', difficulty:'facil', category:'juego' },
  { word:'Poker', hint:'Farol', difficulty:'media', category:'juego' },
  { word:'Monopoly', hint:'Alquiler', difficulty:'media', category:'juego' },
  { word:'Mario Kart', hint:'Concha', difficulty:'media', category:'videojuegos' },
  { word:'Minecraft', hint:'Cubo', difficulty:'facil', category:'videojuegos' },
  { word:'FIFA', hint:'Celebracion', difficulty:'media', category:'videojuegos' },
  { word:'Fortnite', hint:'Baile', difficulty:'facil', category:'videojuegos' },
  { word:'Among Us', hint:'Sospecha', difficulty:'facil', category:'videojuegos' },
  { word:'Zelda', hint:'Trifuerza', difficulty:'dificil', category:'videojuegos' },
  { word:'Camara', hint:'Recuerdo', difficulty:'media', category:'objeto' },
  { word:'Microfono', hint:'Eco', difficulty:'media', category:'objeto' },
  { word:'Guitarra', hint:'Cuerda', difficulty:'facil', category:'musica' },
  { word:'Piano', hint:'Tecla', difficulty:'facil', category:'musica' },
  { word:'Bateria', hint:'Ritmo', difficulty:'facil', category:'musica' },
  { word:'Vinilo', hint:'Aguja', difficulty:'dificil', category:'musica' },
  { word:'Cine', hint:'Butaca', difficulty:'facil', category:'cultura' },
  { word:'Teatro', hint:'Telon', difficulty:'facil', category:'cultura' },
  { word:'Libro', hint:'Pagina', difficulty:'facil', category:'cultura' },
  { word:'Podcast', hint:'Auriculares', difficulty:'media', category:'cultura' },
  { word:'Memoria', hint:'Foto', difficulty:'media', category:'abstracto' },
  { word:'Verguenza', hint:'Silencio', difficulty:'media', category:'abstracto' },
  { word:'Envidia', hint:'Verde', difficulty:'media', category:'abstracto' },
  { word:'Suerte', hint:'Trebol', difficulty:'facil', category:'abstracto' },
  { word:'Caos', hint:'Ruido', difficulty:'media', category:'abstracto' },
  { word:'Drama', hint:'Lagrima', difficulty:'facil', category:'abstracto' },
  { word:'Secreto', hint:'Candado', difficulty:'media', category:'abstracto' },
  { word:'Promesa', hint:'Menique', difficulty:'dificil', category:'abstracto' },
];

// ── EL PINTAMONAS ──────────────────────────────────────────
// Banco curado (10 categorías × 10). Cada entrada: [texto, categoría, dificultad 1-3].
// El texto entre paréntesis es PISTA para el dibujante; la respuesta es lo de fuera.
const PINTA_BANK = [
  // Comida
  ['Gazpacho','Comida',2],['Tortilla española','Comida',2],['Pulpo a la gallega','Comida',3],['Patatas bravas','Comida',2],['Paella','Comida',2],['Buñuelo','Comida',2],['Croqueta','Comida',1],['Sobrasada','Comida',3],['Cocido madrileño','Comida',3],['Menú del día','Comida',3],
  // Animales
  ['Ornitorrinco','Animales',3],['Axolotl','Animales',3],['Tardígrado','Animales',3],['Mantarraya','Animales',2],['Puercoespín','Animales',2],['Topo','Animales',2],['Lamprea','Animales',3],['Dugongo','Animales',3],['Camaleón comiendo mosca','Animales',3],['Capibara','Animales',2],
  // Objetos
  ['Sacacorchos','Objetos',3],['Grapadora','Objetos',2],['Embudo','Objetos',2],['Abrelatas','Objetos',3],['Cascanueces','Objetos',3],['Ventosa','Objetos',2],['Perchero','Objetos',2],['Destornillador de estrella','Objetos',2],['Bisagra','Objetos',3],['Palillo de dientes','Objetos',2],
  // Videojuegos
  ['Minecraft (edificio)','Videojuegos',2],['Among Us','Videojuegos',1],['Portal','Videojuegos',3],['Dark Souls (You Died)','Videojuegos',3],['Tormenta de Fortnite','Videojuegos',3],['GTA buscado','Videojuegos',3],['Hollow Knight','Videojuegos',2],['The Last of Us','Videojuegos',3],['Celeste','Videojuegos',3],['Undertale (Flowey)','Videojuegos',3],
  // Películas
  ['Inception','Películas',3],['El Señor de los Anillos','Películas',3],['Pulp Fiction','Películas',3],['Parásitos','Películas',3],['Interestelar','Películas',3],['Up','Películas',2],['Titanic','Películas',2],['Matrix','Películas',2],['Toy Story','Películas',2],['Cisne Negro','Películas',2],
  // Tecnología
  ['Algoritmo','Tecnología',3],['Nube (cloud)','Tecnología',3],['Bluetooth','Tecnología',3],['Criptomoneda','Tecnología',3],['Bug informático','Tecnología',3],['Inteligencia artificial','Tecnología',3],['Servidor','Tecnología',2],['Firewall','Tecnología',3],['Realidad virtual','Tecnología',2],['Código QR','Tecnología',2],
  // Instituto
  ['Chuleta (cheat sheet)','Instituto',2],['Selectividad','Instituto',3],['Excursión de fin de curso','Instituto',3],['Recreo','Instituto',2],['Suspenso','Instituto',2],['Fotocopiadora','Instituto',2],['Oratoria','Instituto',3],['Trabajo en grupo (solo trabaja uno)','Instituto',3],['Delegado de clase','Instituto',3],['Tutoría con los padres','Instituto',3],
  // Verano
  ['Medusa (marina)','Verano',2],['Salvavidas','Verano',2],['Chiringuito','Verano',2],['Noche de San Juan','Verano',3],['Calambre en el agua','Verano',3],['Flotador de flamingo','Verano',2],['Quemadura de sol','Verano',2],['Arena en el bocadillo','Verano',3],['Melatonina','Verano',3],['Corriente de resaca','Verano',3],
  // Emociones
  ['Vergüenza ajena','Emociones',3],['Nostalgia','Emociones',3],['Envidia','Emociones',3],['Decepción','Emociones',3],['Euforia','Emociones',2],['Melancolía','Emociones',3],['Ansiedad','Emociones',3],['Asco','Emociones',2],['Aburrimiento','Emociones',2],['Orgullo','Emociones',3],
  // Cultura
  ['Karma','Cultura',3],['Déjà vu','Cultura',3],['Sarcasmo','Cultura',3],['Conspiración','Cultura',2],['Democracia','Cultura',3],['Gravedad','Cultura',2],['Paradoja','Cultura',3],['Caos','Cultura',2],['Ironía','Cultura',3],['Relatividad','Cultura',3],
];
// answer = texto sin la aclaración entre paréntesis (lo que escriben los demás)
function pintaAnswer(s){ return String(s).replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g,' ').trim(); }
const PINTA_WORDS = PINTA_BANK.map(([display, cat, diff]) => ({ display, word: pintaAnswer(display), cat, diff }));

// Tiempos y puntos del Pintamonas
const PINTA = {
  GEN_MS:     2600,   // generación de palabra (animación TV)
  PREP_MS:    10000,  // 10 s para memorizar la palabra
  DRAW_MS:    90000,  // 01:30 de dibujo
  END_MS:     13000,  // replay + revelación + clasificación
  HINT_CAT:   60000,  // <=60 s restantes → categoría
  HINT_FIRST: 30000,  // <=30 s restantes → primera letra
  HINT_LEN:   15000,  // <=15 s restantes → nº de letras
  POINTS:     [100, 75, 50],  // 1º, 2º, 3º; resto = 25
  POINTS_REST:25,
  DRAWER_PER: 25,     // +25 al dibujante por cada acierto
};

// ── MENTIROSO ──────────────────────────────────────────────
const MENTIROSO_DECK = [
  'As','Dos','Tres','Cuatro','Cinco','Seis','Siete',
  'Ocho','Nueve','Diez','Jota','Reina','Rey',
];
const MENTIROSO_STATUS = {
  SETUP:'MENTIROSO_SETUP',
  DEALING:'MENTIROSO_DEALING',
  TURN:'MENTIROSO_TURN',
  CHALLENGE:'MENTIROSO_CHALLENGE_WINDOW',
  REVEAL:'MENTIROSO_REVEAL',
  PENALTY:'MENTIROSO_PENALTY',
  NEXT_TURN:'MENTIROSO_NEXT_TURN',
  END:'MENTIROSO_GAME_END',
};
const MENTIROSO_DEFAULT_CARDS = 5;
const MENTIROSO_POINTS = {
  winner:100,
  second:60,
  third:30,
  correctChallenge:20,
  wrongChallenge:-10,
  bluffSuccess:15,
};
const MENTIROSO_RANKS = [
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
const MENTIROSO_SUITS = [
  { id:'S', label:'Picas' },
  { id:'H', label:'Corazones' },
  { id:'D', label:'Diamantes' },
  { id:'C', label:'Treboles' },
];
const MENTIROSO_CHALLENGE_MS = 5000;
let mentirosoChallengeTimer = null;
let mentirosoPenaltyTimer = null;
const MENTIROSO_PENALTY_MS = 6000;

// ── CASO CERRADO ───────────────────────────────────────────
const CASO_ROLES_POOL = ['FISCAL','DEFENSA','TESTIGO','TESTIGO','TESTIGO','JURADO','JURADO','JURADO'];
const CASO_CASES = [
  { id:'c1', titulo:'EL ROBO DE LOS APUNTES', desc:'Alguien accedió al aula fuera de horario y desapareció el expediente de Selectividad del delegado. El acusado niega haber estado allí, pero hay un testigo.', evidencias:['Huella en la papelera','Mensaje borrado de WhatsApp','Cámara de seguridad en el pasillo'] },
  { id:'c2', titulo:'LA FOTO FILTRADA', desc:'Una foto comprometedora de la noche de fin de curso apareció en el grupo de padres. El acusado tenía acceso al móvil y motivo para hacerlo.', evidencias:['Historial de capturas de pantalla','Metadatos de la imagen','Declaración del testigo presencial'] },
  { id:'c3', titulo:'EL FRAUDE DEL VIAJE DE ESTUDIOS', desc:'Alguien cobró dinero a compañeros para un viaje que nunca se organizó. El acusado alega que el viaje fue cancelado por causas ajenas.', evidencias:['Extracto bancario','Correos electrónicos del organizador','Listas de inscritos'] },
  { id:'c4', titulo:'EL CHIVATAZO', desc:'El examen parcial de Matemáticas apareció en manos de varios alumnos antes de su realización. El acusado tenía acceso al despacho del profesor.', evidencias:['Copia del examen original','Declaración de tres alumnos','Registro de acceso al edificio'] },
  { id:'c5', titulo:'LA SUPLANTACIÓN DE IDENTIDAD', desc:'Alguien usó el nombre de otro alumno para acceder a la plataforma educativa y modificar notas. El sistema registró la IP del acceso.', evidencias:['Registro de acceso al sistema','Contraseña compartida en un chat','Cambios en las calificaciones registradas'] },
];

// ── CONTRABANDO ────────────────────────────────────────────
const CASO_PHASES = ['CASO_SETUP','CASO_CASE_GENERATION','CASO_ROLE_ASSIGNMENT','CASO_PRIVATE_BRIEFING','CASO_PREPARATION','CASO_OPENING','CASO_PROSECUTION','CASO_DEFENSE','CASO_WITNESSES','CASO_CROSS_EXAMINATION','CASO_FINAL_STATEMENTS','CASO_JURY_DELIBERATION','CASO_VOTING','CASO_REVEAL','CASO_RESULTS','CASO_GAME_END'];
const CASO_PHASE_LABELS = {
  CASO_SETUP:'Preparando tribunal',
  CASO_CASE_GENERATION:'Generando caso',
  CASO_ROLE_ASSIGNMENT:'Asignando roles',
  CASO_PRIVATE_BRIEFING:'Briefing privado',
  CASO_PREPARATION:'Preparacion',
  CASO_OPENING:'Apertura del juicio',
  CASO_PROSECUTION:'Acusacion',
  CASO_DEFENSE:'Defensa',
  CASO_WITNESSES:'Testigos',
  CASO_CROSS_EXAMINATION:'Interrogatorio',
  CASO_FINAL_STATEMENTS:'Alegatos finales',
  CASO_JURY_DELIBERATION:'Deliberacion',
  CASO_VOTING:'Votacion del jurado',
  CASO_REVEAL:'Revelacion',
  CASO_RESULTS:'Resultados',
  CASO_GAME_END:'Caso cerrado',
};
const CASO_TIMERS = {
  CASO_PRIVATE_BRIEFING:60,
  CASO_PREPARATION:90,
  CASO_OPENING:30,
  CASO_PROSECUTION:60,
  CASO_DEFENSE:60,
  CASO_WITNESSES:90,
  CASO_CROSS_EXAMINATION:90,
  CASO_FINAL_STATEMENTS:60,
  CASO_JURY_DELIBERATION:60,
  CASO_VOTING:30,
};
const CASO_RICH_CASES = [
  { id:'roma', titulo:'EL INCENDIO DE ROMA', desc:'Se acusa al sospechoso de provocar el incendio para hacerse una foto con humo de fondo.', setting:'Roma, anio 64. Una colina, una lira y un mechero sospechosamente moderno.', guilty:'El acusado prendio una cortina solo para ver que pasaba.', innocent:'Fue una sarten olvidada por un cocinero. El acusado solo pasaba cantando.', evidencias:['Mechero moderno en el bolsillo','Foto con humo de fondo','Testigo que oyo una lira'] },
  { id:'croqueta', titulo:'LA ULTIMA CROQUETA', desc:'La ultima croqueta desaparecio de la nevera familiar a las 3 de la madrugada.', setting:'Cocina oscura, plato vacio y una servilleta arrugada.', guilty:'El acusado bajo con linterna y se la comio sin remordimiento.', innocent:'Fue el perro. El acusado solo bajo a por agua.', evidencias:['Mancha de bechamel','Pelo junto al plato','Puerta de nevera mal cerrada'] },
  { id:'playlist', titulo:'SABOTAJE A LA PLAYLIST', desc:'Alguien metio una cancion tristisima en plena subida de la fiesta.', setting:'Altavoz Bluetooth, movil conectado y una pista en silencio.', guilty:'El acusado se harto de la musica y ataco por venganza emocional.', innocent:'Su movil se conecto solo al pasar cerca del altavoz.', evidencias:['Historial de reproduccion','Sonrisa al sonar la cancion','Bluetooth con su nombre'] },
  { id:'ranking', titulo:'EL RANKING AMANADO', desc:'El sistema de puntos subio a una persona al primer puesto sin explicacion.', setting:'Panel digital, teclado abierto y demasiada confianza.', guilty:'El acusado edito el HTML con DevTools delante de todos.', innocent:'Le pidieron el portatil y no cerro sesion.', evidencias:['Captura con DevTools','Cookies en historial','Risa demasiado tranquila'] },
  { id:'examen', titulo:'EL EXAMEN FILTRADO', desc:'El examen final aparecio en un chat antes de empezar la prueba.', setting:'Aula vacia, despacho abierto y un PDF reenviado.', guilty:'El acusado lo fotografio cuando el profesor salio.', innocent:'Otro alumno uso su movil sin permiso.', evidencias:['PDF reenviado','Hora exacta del mensaje','Reflejo en una ventana'] },
  { id:'globos', titulo:'LOS GLOBOS PINCHADOS', desc:'Todos los globos de un cumple acabaron reventados antes de cantar.', setting:'Salon lleno de plastico arrugado y una aguja desaparecida.', guilty:'El acusado estaba celoso de la merienda.', innocent:'Fue una cadena de petardos de fuera.', evidencias:['Aguja en una mesa','Globo con huella','Hermano llorando'] },
  { id:'wifi', titulo:'EL WIFI DEL VECINO', desc:'El acusado lleva meses conectado a una red ajena con una contrasena imposible.', setting:'Router parpadeando, Netflix abierto y saludo raro en el portal.', guilty:'Lo descifro y lo uso para ver series.', innocent:'La red no tenia contrasena. No fue hackeo.', evidencias:['Historial de series','Velocidad sospechosa','Nombre de red guardado'] },
  { id:'foto', titulo:'LA FOTO DE FIN DE CURSO', desc:'La foto oficial salio arruinada con cuernos perfectamente coordinados.', setting:'Patio del instituto, 200 cabezas y una mano estrategica.', guilty:'El acusado practico la tecnica todo el anio.', innocent:'Fue una coincidencia desafortunada.', evidencias:['Brazo en posicion exacta','Ensayos en fotos antiguas','Cara de concentracion'] },
  { id:'rifa', titulo:'LA RIFA AMANADA', desc:'La rifa benefica termino con el acusado ganando el premio principal.', setting:'Bote de papeletas, patinete brillante y demasiada suerte.', guilty:'Metio catorce papeletas con su nombre.', innocent:'Tuvo suerte real por primera vez.', evidencias:['Papeletas con la misma letra','Patinete ya con pegatinas','Sonrisa anticipada'] },
  { id:'cafe', titulo:'EL CAFE DEL PROFE', desc:'Durante un mes el cafe del profesor fue sustituido por descafeinado.', setting:'Sala de profesores, termo sospechoso y calma antinatural.', guilty:'El acusado queria una clase menos intensa.', innocent:'Le encargaron echar agua y se equivoco de bote.', evidencias:['Bote vacio','Profesor relajado','Huella en el termo'] },
];
CASO_RICH_CASES.push(...[
  ['titanic','EL HUNDIMIENTO DEL TITANIC','Se acusa al sospechoso de mover el iceberg unos centimetros a la derecha.','Cubierta helada, violin de fondo y mapa con flechas raras.','El acusado cambio el rumbo por ganar una apuesta.','El iceberg ya venia decidido y el acusado solo aviso tarde.',['Mapa con garabatos','Guante mojado','Telegrama ignorado'],'media'],
  ['examenes','LA INVENCION DE LOS EXAMENES','Alguien invento los examenes para arruinar los recreos de generaciones enteras.','Despacho antiguo, pluma seca y calendario lleno de cruces.','El acusado redacto el primer examen por aburrimiento.','Solo copio una idea que ya circulaba entre profesores.',['Primer folio corregido','Tintero sospechoso','Testigo con ojeras'],'dificil'],
  ['aire','EL AIRE ACONDICIONADO ROTO','El aire del instituto murio justo antes de la foto final.','Aula pegajosa, mando desaparecido y silencio culpable.','El acusado puso 16 grados hasta fundirlo.','La maquina llevaba meses haciendo ruido.',['Mando sin pilas','Factura tecnica','Sudadera en junio'],'facil'],
  ['mando','EL MANDO DE LA TV','El mando desaparecio cinco minutos antes del video de recuerdos.','Sofa hundido, cojines removidos y bateria mordida.','El acusado lo escondio para poner su video primero.','Se cayo dentro de una mochila ajena.',['Pilas en el suelo','Funda con iniciales','Ultima huella en play'],'facil'],
  ['sillas','LA GUERRA DE SILLAS','Una fila de sillas acabo convertida en barricada.','Salon de actos, patas cruzadas y gritos de estrategia.','El acusado inicio la maniobra para guardar sitio.','La fila se descontrolo por una cadena de empujones.',['Plano del salon','Silla con nombre','Audio diciendo ahora'],'media'],
  ['secretos','LOS SECRETOS FILTRADOS','Los secretos de graduacion aparecieron impresos en la mesa del fondo.','Impresora caliente, folios doblados y miradas al suelo.','El acusado imprimio el documento para crear drama.','La impresora repitio un archivo viejo por error.',['Cola de impresion','USB olvidado','Folio con doblez'],'media'],
  ['confeti','EL CONFETI PROHIBIDO','Un canon de confeti exploto durante el discurso serio.','Escenario dorado, papelitos en el micro y directora inmovil.','El acusado pulso el boton por impaciencia.','El temporizador estaba mal programado.',['Mando rojo','Confeti en bolsillo','Cuenta atras mal escrita'],'facil'],
  ['tarta','LA TARTA SIN NOMBRE','La tarta final aparecio con el nombre equivocado.','Pasteleria, caja abollada y rotulador comestible.','El acusado cambio el nombre por una broma.','La pasteleria mezclo dos pedidos.',['Ticket de compra','Rotulador abierto','Caja con otra etiqueta'],'media'],
  ['micro','EL MICRO ABIERTO','Un comentario privado salio por megafonia delante de todos.','Cabina de sonido, cable suelto y eco mortal.','El acusado dejo abierto el micro a proposito.','El boton estaba atascado desde el ensayo.',['Canal sin silenciar','Cinta en boton','Tecnico sudando'],'media'],
  ['baile','EL BAILE SABOTEADO','La coreografia final cambio justo en el momento clave.','Patio iluminado, altavoz temblando y media clase girando al reves.','El acusado envio un tutorial falso.','Habia dos versiones oficiales del baile.',['Video alternativo','Chat fijado','Paso cambiado'],'facil'],
  ['diplomas','LOS DIPLOMAS CAMBIADOS','Varios diplomas llegaron con nombres cruzados.','Mesa ceremonial, sobres abiertos y firma torcida.','El acusado reorganizo los sobres por despecho.','El viento tiro la pila y nadie la reviso.',['Sobre rasgado','Orden alfabetico roto','Firma duplicada'],'media'],
  ['autobus','EL AUTOBUS FANTASMA','El autobus de la excursion salio sin tres personas.','Parada oscura, lista arrugada y conductor sin paciencia.','El acusado dijo que estaban todos para ganar asiento.','La lista tenia nombres repetidos.',['Lista marcada','Asiento reservado','Mensaje a destiempo'],'media'],
  ['wifi2','EL APAGON DE WIFI','El wifi cayo justo cuando habia que enviar trabajos.','Router rojo, pasillo lleno y profesor sin cobertura.','El acusado reinicio el router para ganar tiempo.','La red cayo por saturacion real.',['Cable fuera','Registro del router','Trabajo sin entregar'],'facil'],
  ['alarma','LA ALARMA DE LAS 6','Una alarma sono sin parar durante la ceremonia.','Mochila cerrada, vibracion eterna y caras de odio.','El acusado programo la alarma para cortar el discurso.','Era una alarma vieja que nunca recordo quitar.',['Movil vibrando','Alarma llamada salvarme','Captura de pantalla'],'facil'],
  ['taquilla','LA TAQUILLA SELLADA','Una taquilla amanecio cubierta de cinta como escena criminal.','Pasillo vacio, cinta amarilla y candado intacto.','El acusado la sello para impedir una entrega.','Fue una decoracion mal entendida.',['Cinta comprada','Tijeras cerca','Foto de madrugada'],'media'],
  ['biblioteca','EL LIBRO MALDITO','Un libro prestado volvio con todas las paginas subrayadas.','Biblioteca silenciosa, marcador fluorescente y bibliotecaria seria.','El acusado subrayo para fastidiar al siguiente.','El libro ya estaba marcado de otro curso.',['Tinta reciente','Ficha de prestamo','Pagina arrancada'],'facil'],
  ['proyector','EL PROYECTOR NEGRO','El proyector fallo justo al mostrar las fotos antiguas.','Aula magna, pantalla negra y cable HDMI culpable.','El acusado desenchufo el cable para evitar una foto suya.','El adaptador estaba roto desde antes.',['Cable medio fuera','Foto embarazosa','Adaptador quemado'],'media'],
  ['trofeo','EL TROFEO TORCIDO','El trofeo principal aparecio doblado antes de entregarlo.','Mesa de premios, metal vencido y aplauso incomodo.','El acusado lo uso como microfono en secreto.','Se cayo al transportar la mesa.',['Abolladura lateral','Video borroso','Caja golpeada'],'media'],
  ['nevera','LA NEVERA ABIERTA','Todas las bebidas llegaron calientes al brindis.','Cuarto trasero, nevera abierta y hielo derrotado.','El acusado dejo abierta la puerta buscando su botella.','La goma no cerraba bien.',['Puerta entreabierta','Botella marcada','Charco pequeno'],'facil'],
  ['selfie','EL SELFIE IMPOSIBLE','Un selfie aparecio desde un angulo que nadie admite haber hecho.','Escalera, flash raro y grupo mirando a otro lado.','El acusado uso el movil ajeno para inmortalizarse.','El temporizador saco la foto solo.',['Foto con reflejo','Movil desbloqueado','Tripode improvisado'],'dificil'],
  ['campana','LA CAMPANA FINAL','La campana sono diez minutos antes y todos salieron corriendo.','Pasillo lleno, timbre largo y profesor mirando el reloj.','El acusado activo el timbre manual.','El reloj del sistema estaba adelantado.',['Panel abierto','Reloj desfasado','Testigo en secretaria'],'media'],
  ['llaves','LAS LLAVES DEL GIMNASIO','Las llaves del gimnasio acabaron dentro de una maceta.','Entrada cerrada, tierra removida y entrenamiento cancelado.','El acusado las escondio para evitar educacion fisica.','Se cayeron al regar las plantas.',['Tierra en llavero','Maceta movida','Horario de gimnasia'],'facil'],
  ['pegatinas','LAS PEGATINAS EN EL COCHE','El coche del profesor aparecio cubierto de pegatinas de graduacion.','Parking, luna trasera brillante y risas contenidas.','El acusado lidero la operacion pegatina.','Fue una campaña autorizada que nadie comunico.',['Rollo de pegatinas','Camara del parking','Permiso ambiguo'],'media'],
  ['ensayo','EL ENSAYO FALSO','Medio grupo ensayaba una entrada que no existia.','Escenario vacio, ordenes contradictorias y musica equivocada.','El acusado creo un horario falso para confundir.','El archivo compartido tenia una version antigua.',['Horario editado','Mensaje reenviado','Nombre de archivo v7'],'dificil'],
  ['piscina','LA PISCINA VERDE','La piscina de la fiesta amanecio verde radiactivo.','Agua sospechosa, flotador triste y olor a quimica.','El acusado mezclo productos sin saber.','La depuradora fallo durante la noche.',['Bote de cloro','Filtro atascado','Chanclas mojadas'],'media'],
  ['corona','LA CORONA DEL REY DE LA FIESTA','La corona simbolica desaparecio antes de la votacion.','Mesa central, terciopelo vacio y sospechosos con pelo aplastado.','El acusado se la probo y la escondio.','La guardaron para que no se rompiera.',['Marca en pelo','Caja vacia','Foto con brillo dorado'],'facil'],
  ['luces','LAS LUCES EN MORSE','Las luces del escenario parpadearon formando un mensaje raro.','Mesa DMX, humo y publico confundido.','El acusado programo el parpadeo para mandar una indirecta.','El controlador estaba en modo demo.',['Secuencia grabada','Manual abierto','Mensaje coincidente'],'dificil'],
  ['palomitas','EL CRIMEN DE LAS PALOMITAS','La maquina de palomitas exploto durante el descanso.','Maquina humeante, maiz por el suelo y mantequilla en la pared.','El acusado metio demasiado maiz para impresionar.','La tapa no encajaba bien.',['Cazo lleno','Tapa doblada','Delantal manchado'],'facil'],
  ['disfraz','EL DISFRAZ CAMBIADO','Un disfraz preparado aparecio convertido en otra cosa.','Perchero lleno, tela cortada y alfileres asesinos.','El acusado recorto el disfraz para sabotear la entrada.','Lo confundieron con material de decoracion.',['Retales en mesa','Tijeras con hilo','Etiqueta perdida'],'media'],
  ['helado','EL HELADO DESAPARECIDO','La caja de helados se vacio antes de repartir postre.','Congelador abierto, palitos secos y silencio culpable.','El acusado repartio helados a su grupo primero.','La caja estaba medio vacia al comprarla.',['Ticket incompleto','Palitos en papelera','Congelador escarchado'],'facil'],
  ['entrada','LAS ENTRADAS DOBLES','Aparecieron entradas duplicadas para la misma silla.','Puerta principal, QR repetidos y acomodador perdido.','El acusado duplico entradas para colar invitados.','La impresora repitio una tanda por error.',['QR identico','Archivo duplicado','Silla reclamada'],'media'],
  ['cortina','LA CORTINA CAIDA','La cortina del escenario cayo antes del gran reveal.','Escenario descubierto, cuerda suelta y sorpresa arruinada.','El acusado tiro de la cuerda equivocada por cotillear.','El nudo estaba mal hecho.',['Cuerda marcada','Nudo flojo','Huella en polea'],'media'],
  ['regalo','EL REGALO RECICLADO','El regalo conjunto resulto tener una dedicatoria antigua debajo.','Papel brillante, cinta nueva y tarjeta arrancada.','El acusado reutilizo un regalo para ahorrar.','La tienda vendio una devolucion sin revisar.',['Tarjeta previa','Cinta doble','Ticket raro'],'facil'],
  ['foto2','EL PHOTOSHOP DE LA ORLA','La orla final tenia una cara misteriosamente mejorada.','Ordenador abierto, capas de Photoshop y foto demasiado perfecta.','El acusado retoco su cara y rompio el archivo.','El fotografo aplico un filtro global horrible.',['Archivo PSD','Capa con nombre','Antes y despues'],'dificil'],
  ['mochila','LA MOCHILA CAMBIADA','Dos mochilas identicas intercambiaron contenidos antes del examen.','Pasillo estrecho, cremalleras iguales y nervios.','El acusado cambio la mochila para conseguir apuntes.','Fue una confusion real por modelo identico.',['Llavero movido','Apuntes dentro','Camara de pasillo'],'media'],
  ['playlist2','EL BIS FINAL ROBADO','La cancion final sonó antes de tiempo y arruino el cierre.','Mesa de DJ, lista alterada y publico cantando pronto.','El acusado adelanto la pista por protagonismo.','El modo aleatorio estaba activado.',['Cola de reproduccion','Boton shuffle','Mensaje quiero esa ya'],'facil'],
  ['fuente','LA FUENTE CON ESPUMA','La fuente del patio amanecio como un jacuzzi.','Patio central, espuma gigante y olor a lavanda.','El acusado echo jabon para grabar un video.','Un producto de limpieza cayo accidentalmente.',['Bote de jabon','Video vertical','Espuma en zapatos'],'media'],
  ['ascensor','EL ASCENSOR SECUESTRADO','El ascensor estuvo bloqueado en la planta cero toda la tarde.','Botonera gastada, cartel de averia y cola larga.','El acusado mantuvo pulsado el boton para reservarlo.','El sensor de puerta fallaba.',['Huella en boton','Registro de llamadas','Puerta sensible'],'media'],
  ['pancarta','LA PANCARTA AL REVES','La pancarta de despedida se colgo al reves delante de todos.','Fachada, bridas tensas y letras invertidas.','El acusado la colgo rapido para acabar antes.','El diseno venia invertido de imprenta.',['Bridas cortadas','Archivo espejo','Escalera usada'],'facil'],
  ['mesa','LA MESA DE LOS PROFES','La mesa reservada para profesores acabo ocupada por alumnos.','Comedor, cartel escondido y platos elegantes.','El acusado cambio el cartel por hambre.','El cartel se cayo solo y nadie lo vio.',['Cartel bajo mesa','Servilleta marcada','Foto del antes'],'facil'],
  ['humo','LA MAQUINA DE HUMO','La sala se lleno de humo en mitad de una explicacion seria.','Cabina tecnica, maquina caliente y alarma dudando.','El acusado activo la maquina para entrada dramatica.','El sensor recibio una orden repetida.',['Boton pulsado','Liquido gastado','Video triunfal'],'media'],
].map(([id,titulo,desc,setting,guilty,innocent,evidencias,difficulty]) => ({ id, titulo, title:titulo, desc, accusation:desc, setting, guilty, innocent, evidencias, evidence:evidencias, difficulty })));

const CONTRABANDO_ITEMS = [
  { id:'cb1', objeto:'Algo azul', code:'AZUL-17', emoji:'🔵' },
  { id:'cb2', objeto:'Algo que haga ruido', code:'RUIDO-03', emoji:'🎚️' },
  { id:'cb3', objeto:'Algo relacionado con el verano', code:'SOL-22', emoji:'☀️' },
  { id:'cb4', objeto:'Algo que produzca luz', code:'LUZ-09', emoji:'🔦' },
  { id:'cb5', objeto:'Algo que tenga ruedas', code:'RUEDA-41', emoji:'🛞' },
  { id:'cb6', objeto:'Algo relacionado con el instituto', code:'AULA-26', emoji:'🏫' },
  { id:'cb7', objeto:'Algo que mida más de 20 centímetros', code:'MEDIDA-20', emoji:'📏' },
  { id:'cb8', objeto:'Algo que empiece por M', code:'M-01', emoji:'Ⓜ️' },
  { id:'cb9', objeto:'Algo que brille o refleje luz', code:'REFLEJO-12', emoji:'✨' },
  { id:'cb10', objeto:'Algo con una etiqueta o marca visible', code:'SELLO-88', emoji:'🏷️' },
  { id:'cb11', objeto:'Algo que quepa dentro de una mano cerrada', code:'MINI-05', emoji:'✊' },
  { id:'cb12', objeto:'Algo que parezca demasiado sospechoso', code:'SOMBRA-66', emoji:'🕶️' },
  { id:'cb13', objeto:'Algo transparente', code:'CRISTAL-31', emoji:'🪟' },
  { id:'cb14', objeto:'Algo circular', code:'CIRCULO-44', emoji:'⭕' },
  { id:'cb15', objeto:'Algo con más de tres colores', code:'COLOR-73', emoji:'🌈' },
  { id:'cb16', objeto:'Algo que pese más de lo que parece', code:'PESO-18', emoji:'⚖️' },
  { id:'cb17', objeto:'Algo que sirva para escribir', code:'TINTA-02', emoji:'✒️' },
  { id:'cb18', objeto:'Algo que se pueda abrir y cerrar', code:'BISAGRA-19', emoji:'📂' },
  { id:'cb19', objeto:'Algo que tenga una fecha', code:'FECHA-11', emoji:'📅' },
  { id:'cb20', objeto:'Algo que huela fuerte', code:'OLOR-37', emoji:'🧴' },
  { id:'cb21', objeto:'Algo blando', code:'BLANDO-64', emoji:'🧽' },
  { id:'cb22', objeto:'Algo metálico', code:'METAL-90', emoji:'🔩' },
  { id:'cb23', objeto:'Algo que pueda contener agua', code:'AGUA-55', emoji:'🥤' },
  { id:'cb24', objeto:'Algo con una cremallera', code:'ZIP-28', emoji:'🎒' },
  { id:'cb25', objeto:'Algo que tenga una pantalla', code:'PANTALLA-77', emoji:'📱' },
  { id:'cb26', objeto:'Algo que se use en clase', code:'CLASE-14', emoji:'📚' },
  { id:'cb27', objeto:'Algo negro', code:'NEGRO-06', emoji:'⚫' },
  { id:'cb28', objeto:'Algo pequeño pero útil', code:'UTIL-39', emoji:'🧷' },
  { id:'cb29', objeto:'Algo que tenga letras grandes', code:'LETRAS-70', emoji:'🔠' },
  { id:'cb30', objeto:'Algo que parezca de oficina', code:'OFICINA-21', emoji:'📎' },
  { id:'cb31', objeto:'Algo que pueda esconderse fácilmente', code:'OCULTO-42', emoji:'🕳️' },
  { id:'cb32', objeto:'Algo que tenga una cuerda o cable', code:'CABLE-35', emoji:'🔌' },
  { id:'cb33', objeto:'Algo que empiece por S', code:'S-13', emoji:'🇸' },
  { id:'cb34', objeto:'Algo que haya estado en una mochila', code:'MOCHILA-58', emoji:'🎒' },
  { id:'cb35', objeto:'Algo que pueda hacer sombra', code:'SOMBRA-24', emoji:'🌑' },
  { id:'cb36', objeto:'Algo que tenga una esquina afilada', code:'ESQUINA-83', emoji:'📐' },
];
// Tipos de misión — cada objetivo se etiqueta con uno
const CONTRABANDO_MISSION_KINDS = [
  { id:'normal',  name:'ENTREGA ESTÁNDAR', desc:'Trae la mercancía a la caja.', weight:30, mult:1,   bonus:0,  sfx:'mission' },
  { id:'urgent',  name:'ENVÍO URGENTE',    desc:'Vale el DOBLE. Solo 25 segundos.', weight:14, mult:2, bonus:0, timeWindow:25000, sfx:'urgent' },
  { id:'rare',    name:'MERCANCÍA RARA',   desc:'Pieza única. Vale doble.', weight:10, mult:2, bonus:0, sfx:'rare' },
  { id:'fragile', name:'MERCANCÍA FRÁGIL', desc:'No puede tocar el suelo. Cuidado al transportarla.', weight:10, mult:1, bonus:30, sfx:'fragile' },
  { id:'double',  name:'MERCANCÍA DOBLE',  desc:'Hay que traer DOS objetos distintos. Ambos se validan juntos.', weight:10, mult:1, bonus:60, requiresItems:2, sfx:'double' },
  { id:'heavy',   name:'CONTRABANDO PESADO', desc:'DOS personas deben transportar el objeto. Ambas presentes en la caja.', weight:8, mult:1, bonus:40, requiresPeople:2, sfx:'heavy' },
  { id:'covert',  name:'OBJETIVO ENCUBIERTO', desc:'Solo un miembro del equipo recibe la descripción. Debe explicársela al resto.', weight:8, mult:1, bonus:50, sfx:'covert' },
];

// Eventos aleatorios — pulsan durante la operación
const CONTRABANDO_EVENTS = [
  { id:'inspection',   name:'INSPECCIÓN',       desc:'Todos los jugadores deben quedarse CONGELADOS 10 segundos.', duration:10000, intensity:'red',   sfx:'siren'   },
  { id:'interference', name:'INTERFERENCIAS',   desc:'Pantalla saturada. Los objetivos se ocultan unos segundos.', duration:8000,  intensity:'glitch', sfx:'static'  },
  { id:'blackmarket',  name:'MERCADO NEGRO',    desc:'Durante 30 segundos las acciones del mercado cuestan la mitad.', duration:30000, intensity:'gold', sfx:'market'  },
  { id:'priority',     name:'ENVÍO PRIORITARIO',desc:'Misión extra disponible para todos. Triple recompensa, 30 segundos.', duration:30000, intensity:'amber', sfx:'priority' },
  { id:'maxalert',     name:'ALERTA MÁXIMA',    desc:'Todo vale el DOBLE durante 60 segundos.', duration:60000, intensity:'red', sfx:'alert'   },
];

// Mercado negro — acciones por fichas
const CONTRABANDO_MARKET_ACTIONS = [
  { id:'hint',        name:'PISTA',              desc:'La TV revela una pista visual de tu objetivo.', cost:1 },
  { id:'doubleNext',  name:'DUPLICAR RECOMPENSA',desc:'Tu próxima entrega vale el doble.',             cost:2 },
  { id:'blockRival',  name:'BLOQUEAR RIVAL',     desc:'La próxima entrega del equipo rival no suma puntos.', cost:3, requiresTarget:true },
  { id:'revealNext',  name:'REVELAR SIGUIENTE',  desc:'Ves cuál será tu siguiente mercancía.',         cost:1 },
  { id:'shield',      name:'ESCUDO',             desc:'Te protege del próximo evento que te afecte.',  cost:2 },
];

const CONTRABANDO_TEAM_NAMES = {
  rojo:'Banda Roja', azul:'Banda Azul', amarillo:'Banda Amarilla', verde:'Banda Verde',
};
const CONTRABANDO_DURATION_MS = Math.max(1, parseInt(process.env.CONTRABANDO_DURATION_MINUTES || '12', 10) || 12) * 60 * 1000;
const CONTRABANDO_FINAL_RUSH_MS = 2 * 60 * 1000; // últimos 2 minutos
const CONTRABANDO_FINAL_RUSH_MULT = 1.5;
const CONTRABANDO_PULSE_MS = 7000;          // cada 7s el motor decide algo
const CONTRABANDO_EVENT_CHANCE = 0.28;      // probabilidad de evento por pulso
const CONTRABANDO_START_TOKENS = 3;         // fichas iniciales por equipo
const CONTRABANDO_TOKEN_REWARD_EVERY = 3;   // 1 ficha extra cada N entregas válidas

const CONTRABANDO_SCORING = {
  rankBase: [120, 70, 40],
  speed: [
    { ms:30000, points:40, label:'entrega relampago' },
    { ms:60000, points:25, label:'entrega rapida' },
    { ms:90000, points:10, label:'entrega limpia' },
  ],
  streakStep:15,
  streakMax:45,
  rejectionPenalty:15,
  rejectionPenaltyMax:45,
  minimumAccepted:10,
};

const CONTRABANDO_STATUS = {
  SETUP:'CONTRABANDO_SETUP',
  TEAM_REVEAL:'CONTRABANDO_TEAM_REVEAL',
  CAPTAINS:'CONTRABANDO_CAPTAINS',
  BRIEFING:'CONTRABANDO_BRIEFING',
  ACTIVE:'CONTRABANDO_ACTIVE',
  EVENT:'CONTRABANDO_EVENT',
  VALIDATION:'CONTRABANDO_VALIDATION',
  FINAL_RUSH:'CONTRABANDO_FINAL_RUSH',
  RESULTS:'CONTRABANDO_RESULTS',
  WINNER:'CONTRABANDO_WINNER',
  END:'CONTRABANDO_END',
};

const CONTRABANDO_TRANSITIONS = {
  [CONTRABANDO_STATUS.SETUP]: [CONTRABANDO_STATUS.TEAM_REVEAL],
  [CONTRABANDO_STATUS.TEAM_REVEAL]: [CONTRABANDO_STATUS.CAPTAINS, CONTRABANDO_STATUS.BRIEFING, CONTRABANDO_STATUS.SETUP],
  [CONTRABANDO_STATUS.CAPTAINS]: [CONTRABANDO_STATUS.BRIEFING, CONTRABANDO_STATUS.TEAM_REVEAL, CONTRABANDO_STATUS.SETUP],
  [CONTRABANDO_STATUS.BRIEFING]: [CONTRABANDO_STATUS.ACTIVE, CONTRABANDO_STATUS.SETUP],
  [CONTRABANDO_STATUS.ACTIVE]: [CONTRABANDO_STATUS.EVENT, CONTRABANDO_STATUS.VALIDATION, CONTRABANDO_STATUS.FINAL_RUSH, CONTRABANDO_STATUS.RESULTS],
  [CONTRABANDO_STATUS.EVENT]: [CONTRABANDO_STATUS.ACTIVE, CONTRABANDO_STATUS.FINAL_RUSH, CONTRABANDO_STATUS.RESULTS],
  [CONTRABANDO_STATUS.VALIDATION]: [CONTRABANDO_STATUS.ACTIVE, CONTRABANDO_STATUS.FINAL_RUSH, CONTRABANDO_STATUS.RESULTS],
  [CONTRABANDO_STATUS.FINAL_RUSH]: [CONTRABANDO_STATUS.EVENT, CONTRABANDO_STATUS.VALIDATION, CONTRABANDO_STATUS.RESULTS],
  [CONTRABANDO_STATUS.RESULTS]: [CONTRABANDO_STATUS.WINNER],
  [CONTRABANDO_STATUS.WINNER]: [CONTRABANDO_STATUS.END],
  [CONTRABANDO_STATUS.END]: [],
};

const CONTRABANDO_STATUS_ALIASES = {
  CONTRABANDO_PREPARATION: CONTRABANDO_STATUS.SETUP,
  CONTRABANDO_LEADERS: CONTRABANDO_STATUS.CAPTAINS,
  CONTRABANDO_CAPTAIN_SELECT: CONTRABANDO_STATUS.CAPTAINS,
};

const CONTRABANDO_BRIEFING_MS = 15000;

// ── PLANO SECUENCIA ────────────────────────────────────────
function planoReferenceCard(title, type) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
    <defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="1"><stop stop-color="#111"/><stop offset="1" stop-color="#392411"/></linearGradient></defs>
    <rect width="960" height="540" fill="url(#g)"/>
    <rect x="42" y="38" width="876" height="464" fill="none" stroke="#d7b46a" stroke-width="6"/>
    <text x="480" y="106" text-anchor="middle" font-family="Arial Black,Arial" font-size="28" letter-spacing="8" fill="#d7b46a">${String(type || 'scene').toUpperCase()}</text>
    <text x="480" y="285" text-anchor="middle" font-family="Arial Black,Arial" font-size="72" fill="#f4ead6">${String(title || 'REFERENCIA').toUpperCase()}</text>
    <text x="480" y="380" text-anchor="middle" font-family="Arial" font-size="25" fill="#f4ead6" opacity=".72">recread la composicion con cuerpos y objetos reales</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const PLANO_STATUS = {
  SETUP:'PLANO_SETUP',
  CAMERA:'PLANO_CAMERA_CONNECT',
  TEAM_REVEAL:'PLANO_TEAM_REVEAL',
  REFERENCE:'PLANO_REFERENCE_REVEAL',
  PREPARATION:'PLANO_PREPARATION',
  LIVE:'PLANO_LIVE_CAPTURE',
  REVIEW:'PLANO_REVIEW',
  JUDGING:'PLANO_JUDGING',
  RESULTS:'PLANO_RESULTS',
  END:'PLANO_GAME_END',
};

const PLANO_SCENES = [
  { id:'ps1', escena:'LA BODA', desc:'Un personaje hace la propuesta de matrimonio, otro acepta entre lágrimas, y un tercero llega tarde y lo interrumpe todo.', personajes:['Propone','Acepta','Interrumpe'], tiempo:120 },
  { id:'ps2', escena:'EL INTERROGATORIO', desc:'Detective interroga a sospechoso mientras testigo nervioso espera fuera. Hay un giro al final.', personajes:['Detective','Sospechoso','Testigo'], tiempo:90 },
  { id:'ps3', escena:'LA DESPEDIDA', desc:'Dos amigos se separan en una estación. Uno parte, el otro se queda. En el último momento cambian de opinión.', personajes:['Se va','Se queda','Narrador'], tiempo:90 },
  { id:'ps4', escena:'EL PRIMER DÍA DE TRABAJO', desc:'Nuevo empleado llega nervioso, jefe lo recibe frío, compañero lo salva de la situación más incómoda.', personajes:['Nuevo','Jefe','Compañero'], tiempo:120 },
  { id:'ps5', escena:'LA DISCUSIÓN', desc:'Dos personajes discuten por un malentendido mientras un mediador intenta calmar la situación con resultados desastrosos.', personajes:['Personaje A','Personaje B','Mediador'], tiempo:90 },
  { id:'ps6', escena:'EL EXAMEN ORAL', desc:'Un alumno responde (inventando) preguntas de un examen oral ante un tribunal muy exigente. Debe parecer convincente.', personajes:['Alumno','Examinador','Secretario'], tiempo:90 },
];

const PLANO_REFERENCE_SEEDS = [
  ['La Ultima Cena','painting','Recread una cena dramatica con alguien en el centro y todos reaccionando.','Usad mesa, sillas, vasos o cualquier objeto para marcar la composicion.'],
  ['El nacimiento de Venus','painting','Figura central entrando en escena mientras el resto crea viento, marco y sorpresa.','Una manta o chaqueta puede funcionar como concha o tela.'],
  ['El grito','painting','Una persona grita al centro y el resto crea un fondo inquietante.','Exagerad manos, caras y perspectiva.'],
  ['Titanic en la proa','movie','Dos personas recrean la proa del barco con pose heroica.','Usad una silla o esquina como proa.'],
  ['Abbey Road','album_cover','Cuatro personas cruzan en fila con actitud de portada legendaria.','Marcadd una linea imaginaria y caminad congelados.'],
  ['Anuncio de perfume','ad','Una persona posa como estrella de perfume, el resto crea viento y lujo absurdo.','Objeto pequeno como frasco, mirada intensa y mucho drama.'],
  ['Foto de familia incomoda','photo_prompt','Todos posan como una familia que oculta un secreto terrible.','Sonrisas tensas, distancia rara y alguien mirando fuera.'],
  ['Pelea de telenovela','random_scene','Una bofetada congelada, una traicion y testigos escandalizados.','Congelad el instante mas exagerado.'],
  ['Juicio absurdo','random_scene','Juez, acusado, abogado y publico reaccionan ante una prueba ridicula.','Una caja, botella o zapato puede ser la prueba.'],
  ['Portada de revista','photo_prompt','Todos posan como celebridades en una portada imposible.','Diferentes alturas, poses duras y mirada a camara.'],
  ['Escena de terror','movie','Una victima descubre algo horrible mientras el peligro aparece detras.','Jugad con niveles: primer plano, sombra y reaccion.'],
  ['Novio distraido','meme','Tres personas recrean el triangulo visual de sorpresa, distraccion y enfado.','Lo importante es la direccion de las miradas.'],
  ['Mujer gritando al gato','meme','Un lado acusa dramaticamente y el otro responde con indiferencia total.','Separad la escena en dos mitades.'],
  ['Portada disco dramatica','album_cover','Banda seria mirando al horizonte como si acabara de sacar un hit triste.','Formacion triangular y nadie sonrie.'],
  ['La creacion de Adan','painting','Dos manos casi se tocan en el centro y el resto crea el marco humano.','El espacio entre dedos es la clave.'],
  ['Libertad guiando al pueblo','painting','Una figura lidera una multitud en pose heroica.','Usad una chaqueta como bandera.'],
  ['Las Meninas','painting','Composicion de corte: figura central, asistentes y alguien observando desde atras.','Colocad gente a distintas profundidades.'],
  ['Napoleon heroico','painting','Una persona lidera en pose imposible sobre un caballo imaginario.','Una silla sirve de caballo.'],
  ['Casablanca despedida','movie','Dos personas se despiden con niebla imaginaria y tension romantica.','Miradas contenidas, distancia y dramatismo.'],
  ['Matrix esquivando balas','movie','Una persona se inclina imposible mientras los demas son balas congeladas.','Usad brazos como trayectorias de bala.'],
  ['Rocky victoria','movie','Celebracion de victoria con brazos arriba y equipo animando.','La energia vale mas que el decorado.'],
  ['Duelo espacial','movie','Dos rivales se enfrentan con espadas imaginarias y testigos en tension.','Palos, botellas o brazos funcionan como sable.'],
  ['Pasillo de terror','movie','Una figura inquietante aparece mientras otros reaccionan atrapados.','Cread profundidad con dos filas.'],
  ['Robo laser','movie','Alguien roba un objeto sin tocar lasers imaginarios.','Los demas hacen lasers con brazos.'],
  ['Equipo superheroico','movie','Pose grupal de heroes antes de salvar el mundo.','Cada persona debe tener una silueta distinta.'],
  ['El pensador','painting','Una figura piensa intensamente mientras el mundo se derrumba alrededor.','Centro quieto, alrededor caos congelado.'],
  ['Ballet dramatico','photo_prompt','Composicion elegante con poses imposibles y una estrella central.','Manos, puntas y lineas largas.'],
  ['Rueda de prensa','random_scene','Una celebridad contesta mientras periodistas atacan con preguntas.','Objetos como microfonos improvisados.'],
  ['Atraco congelado','random_scene','Ladrones, victimas y seguridad congelados en el segundo mas tenso.','Claridad de roles y diagonales.'],
  ['Boda interrumpida','random_scene','Alguien interrumpe una boda justo antes del si.','Novios al centro, publico escandalizado.'],
  ['Graduacion epica','photo_prompt','Momento de graduacion como portada final de pelicula.','Objetos al aire y cara de victoria.'],
  ['Detectives noir','photo_prompt','Investigadores alrededor de una pista misteriosa.','Sombras, manos en barbilla y sospecha.'],
  ['Concierto final','album_cover','Banda en pleno climax musical con publico enloquecido.','Instrumentos imaginarios pero poses claras.'],
  ['Anuncio deportivo','ad','Atleta congelado en momento heroico y equipo celebrando.','Exagerad el movimiento detenido.'],
  ['Chef estrella','random_scene','Un chef presenta plato imposible mientras cocina arde en caos.','Objeto pequeno como plato principal.'],
  ['Expedicion perdida','photo_prompt','Exploradores descubren algo enorme fuera de camara.','Todos miran al mismo punto.'],
  ['TV de madrugada','random_scene','Presentador, invitado raro y publico improvisado.','Una silla y objeto raro bastan.'],
  ['Quirofano absurdo','random_scene','Equipo medico intenta salvar un objeto ridiculo.','Seriedad maxima ante algo absurdo.'],
  ['Spiderman senalando','meme','Varias personas se senalan acusandose mutuamente.','Simetria y dedos claros.'],
  ['Sofa dramatico','meme','Una persona en el centro rodeada de presencias intimidantes.','Composicion frontal y tension exagerada.'],
  ['Boyband 2000','album_cover','Grupo con poses serias, chaquetas y mirada al destino.','Escalonad alturas.'],
  ['Premio cinematografico','photo_prompt','Ganador llorando con premio mientras todos aplauden demasiado.','Un objeto cualquiera es el premio.'],
  ['Reality show eliminacion','random_scene','Presentador anuncia eliminado y todos reaccionan como si fuera tragedia.','El momento es la reaccion colectiva.'],
  ['Museo viviente','painting','Todos son estatuas o cuadros dentro de una sala imaginaria.','Cuerpos quietos y marcos con brazos.'],
  ['Persecucion lenta','movie','Todos corren dramaticamente pero congelados como trailer de accion.','Pies, brazos y viento imaginario.'],
  ['Clase de magia','movie','Profesor ensena hechizo y alumnos reaccionan al desastre.','Boligrafos o palos como varitas.'],
  ['Colonia escolar','ad','Producto absurdo presentado como lujo extremo.','El objeto debe verse importante.'],
  ['Final de musical','movie','Todos terminan una coreografia con pose final.','Formacion amplia y manos arriba.'],
  ['Cataclismo en directo','photo_prompt','Reportero intenta hablar mientras todo vuela a su alrededor.','Una persona reporta, el resto crea caos.'],
  ['Cena de villanos','random_scene','Villanos reunidos trazan un plan malisimo con maxima solemnidad.','Manos juntas, miradas torcidas y objeto central.'],
];

PLANO_REFERENCE_SEEDS.forEach(([title, type, description, tips], i) => {
  PLANO_SCENES.push({
    id:`ref${String(i + 1).padStart(2, '0')}`,
    title,
    type,
    imageUrl:planoReferenceCard(title, type),
    difficulty:i % 7 === 0 ? 'dificil' : i % 3 === 0 ? 'media' : 'facil',
    description,
    tips,
    escena:title.toUpperCase(),
    desc:description,
    tiempo:30,
  });
});

// ── ÚLTIMO EXAMEN (ROSCO DOBLE) ──────────────────────────────
// Banco real de 60 preguntas nivel 4º ESO. Dos roscos independientes.
// Cada pregunta: { id, team, letter, subject, difficulty, question, answer, acceptedAnswers, points }
function examenPoints(difficulty) {
  return difficulty === 'hard' ? 20 : difficulty === 'medium' ? 15 : 10;
}
function examenQ(team, letter, subject, difficulty, question, answer, accepted) {
  const acceptedAnswers = (accepted && accepted.length ? accepted : [answer]).map(s => String(s).toLowerCase().trim());
  return {
    id: `${team}-${letter}-${subject.slice(0,3)}-${Math.random().toString(36).slice(2,6)}`,
    team, letter, subject, difficulty,
    question, answer,
    acceptedAnswers,
    points: examenPoints(difficulty),
  };
}
const EXAMEN_BANK = {
  A: [
    examenQ('A','A','lengua','easy','Con la A: artículo determinado plural masculino','los',['los']),
    examenQ('A','B','biología','easy','Con la B: órgano que bombea la sangre','corazón',['corazon','corazón']),
    examenQ('A','C','geografía','easy','Con la C: capital de Francia','parís',['paris','parís']),
    examenQ('A','D','matemáticas','medium','Con la D: nombre del resultado de una división','cociente',['cociente']),
    examenQ('A','E','historia','easy','Con la E: continente donde está España','europa',['europa']),
    examenQ('A','F','física','medium','Con la F: unidad de la fuerza en el SI','newton',['newton','newtons']),
    examenQ('A','G','geografía','medium','Con la G: cordillera que separa Francia y España','pirineos',['pirineos','los pirineos']),
    examenQ('A','H','historia','medium','Con la H: año en que Colón llegó a América','1492',['1492','mil cuatrocientos noventa y dos']),
    examenQ('A','I','lengua','easy','Con la I: idioma oficial de Italia','italiano',['italiano']),
    examenQ('A','J','cultura','easy','Con la J: deporte que se juega en pista con red y raquetas','tenis',['tenis']),
    examenQ('A','L','biología','medium','Con la L: orgánulo de la célula que digiere','lisosoma',['lisosoma','lisosomas']),
    examenQ('A','M','matemáticas','easy','Con la M: resultado de multiplicar dos números','producto',['producto']),
    examenQ('A','N','historia','medium','Con la N: emperador francés derrotado en Waterloo','napoleón',['napoleon','napoleón']),
    examenQ('A','O','química','medium','Con la O: gas que respiramos imprescindible para la vida','oxígeno',['oxigeno','oxígeno']),
    examenQ('A','P','geografía','easy','Con la P: planeta en el que vivimos','tierra',['tierra','la tierra']),
    examenQ('A','Q','química','hard','Con la Q: símbolo químico del hierro','fe',['fe','hierro']),
    examenQ('A','R','lengua','medium','Con la R: figura literaria que repite sonidos al final del verso','rima',['rima']),
    examenQ('A','S','biología','easy','Con la S: líquido rojo que circula por las venas','sangre',['sangre']),
    examenQ('A','T','matemáticas','medium','Con la T: triángulo con los tres lados iguales','equilátero',['equilatero','equilátero','triangulo equilátero','triángulo equilátero']),
    examenQ('A','U','geografía','medium','Con la U: país europeo cuya capital es Kiev','ucrania',['ucrania']),
    examenQ('A','V','física','hard','Con la V: magnitud que mide el espacio recorrido por unidad de tiempo','velocidad',['velocidad']),
    examenQ('A','X','cultura','hard','Contiene la X: instrumento de percusión con láminas de madera','xilófono',['xilofono','xilófono']),
    examenQ('A','Y','cultura','easy','Con la Y: red social del pájaro azul (antes Twitter)','x',['x','twitter']),
    examenQ('A','Z','historia','medium','Con la Z: civilización mesoamericana derrotada por Hernán Cortés','aztecas',['aztecas','azteca','imperio azteca']),
    examenQ('A','A','biología','easy','Con la A: animal terrestre más grande','elefante',['elefante']),
    examenQ('A','C','química','hard','Con la C: número atómico del carbono','seis',['seis','6']),
    examenQ('A','M','historia','medium','Con la M: rey mago que llevó mirra al Niño Jesús','baltasar',['baltasar']),
    examenQ('A','P','lengua','medium','Con la P: parte de la oración que indica acción','verbo',['verbo']),
    examenQ('A','S','física','hard','Con la S: unidad de tiempo en el SI','segundo',['segundo','segundos']),
    examenQ('A','T','geografía','medium','Con la T: río más largo de la península ibérica','tajo',['tajo','el tajo']),
  ],
  B: [
    examenQ('B','A','geografía','easy','Con la A: capital de España','madrid',['madrid']),
    examenQ('B','B','biología','easy','Con la B: órgano que se utiliza para respirar','pulmón',['pulmon','pulmón','pulmones']),
    examenQ('B','C','historia','medium','Con la C: nombre del primer rey católico junto a Isabel','fernando',['fernando','fernando ii','fernando el catolico']),
    examenQ('B','D','matemáticas','medium','Con la D: número de lados de un decágono','diez',['diez','10']),
    examenQ('B','E','química','medium','Con la E: cambio de estado de líquido a gas','evaporación',['evaporacion','evaporación']),
    examenQ('B','F','cultura','easy','Con la F: deporte con balón y once jugadores por equipo','fútbol',['futbol','fútbol']),
    examenQ('B','G','lengua','medium','Con la G: género literario al que pertenece la novela','narrativa',['narrativa','género narrativo','genero narrativo']),
    examenQ('B','H','geografía','medium','Con la H: continente más poblado','asia',['asia']),
    examenQ('B','I','historia','easy','Con la I: revolución industrial empezó en este país','inglaterra',['inglaterra','reino unido']),
    examenQ('B','J','biología','medium','Con la J: hueso que une fémur y tibia','rótula',['rotula','rótula']),
    examenQ('B','L','física','medium','Con la L: fenómeno por el que vemos los objetos','luz',['luz']),
    examenQ('B','M','matemáticas','medium','Con la M: número primo entre 10 y 20','once',['once','11','trece','13','diecisiete','17','diecinueve','19']),
    examenQ('B','N','geografía','medium','Con la N: río más largo del mundo','nilo',['nilo','el nilo']),
    examenQ('B','O','cultura','medium','Con la O: juegos deportivos que se celebran cada 4 años','olimpiadas',['olimpiadas','olímpicos','juegos olímpicos','olimpiadas','olimpicos']),
    examenQ('B','P','química','medium','Con la P: número de protones que tiene el hidrógeno','uno',['uno','1']),
    examenQ('B','Q','lengua','hard','Con la Q: pronombre relativo más usado','que',['que']),
    examenQ('B','R','biología','easy','Con la R: órgano que filtra la sangre y produce orina','riñón',['riñon','riñón','riñones']),
    examenQ('B','S','historia','medium','Con la S: dictador español del siglo XX','franco',['franco','francisco franco']),
    examenQ('B','T','geografía','easy','Con la T: capital de Japón','tokio',['tokio','tokyo']),
    examenQ('B','U','matemáticas','medium','Con la U: figura geométrica con un único lado curvo y cerrado','círculo',['circulo','círculo']),
    examenQ('B','V','química','medium','Con la V: dióxido de carbono o CO₂ tiene este número de átomos de oxígeno','dos',['dos','2']),
    examenQ('B','X','física','hard','Contiene la X: símbolo de la incógnita más usado en matemáticas','x',['x']),
    examenQ('B','Y','geografía','medium','Con la Y: moneda oficial de Japón','yen',['yen']),
    examenQ('B','Z','cultura','medium','Con la Z: signo del zodíaco simbolizado por una balanza','libra',['libra']),
    examenQ('B','D','historia','hard','Con la D: tratado que partió el mundo entre España y Portugal en 1494','tordesillas',['tordesillas','tratado de tordesillas']),
    examenQ('B','E','biología','medium','Con la E: aparato que digiere los alimentos','digestivo',['digestivo','aparato digestivo','sistema digestivo']),
    examenQ('B','F','química','hard','Con la F: fórmula química del agua','h2o',['h2o','h₂o','agua']),
    examenQ('B','L','lengua','medium','Con la L: idioma del que provienen muchas palabras españolas','latín',['latin','latín']),
    examenQ('B','S','matemáticas','hard','Con la S: nombre del polígono de seis lados','hexágono',['hexagono','hexágono']),
    examenQ('B','V','cultura','medium','Con la V: cantante español que cantó "Macarena"','los del río',['los del rio','los del río']),
  ],
};

// (compat) algunos puntos antiguos siguen usando EXAMEN_QUESTIONS — dejamos un proxy vacío.
const EXAMEN_QUESTIONS = {};

// ═══════════════════════════════════════════════════════════
// ESTADO GLOBAL
// ═══════════════════════════════════════════════════════════
let state = {
  phase: 'STANDBY',       // STANDBY | VOTING | LOBBY | TEAM_REVEAL | GAME_INTRO | GAME_ACTIVE | RESULTS | RANKING | AWARDS | SHOWCASE
  players: [],            // { id, name, team, teamGameId, points, connected, socketId, joinedAt }
  vote: null,             // { title, options:[{label,count,voterIds:[],color}], open, total }
  activeGame: null,       // nombre del juego activo
  gamesPlayed: [],        // ids de juegos jugados
  music: { current: null, suggestions: [] },
  audio: { masterVolume:.85, musicVolume:.36, sfxVolume:.78, muted:false },
  gameState: {},          // estado específico de juego
  contrabandoGame: null,
  planoMedia: { frame:null, photos:[], camera:{ connected:false, lastSeenAt:null, manualOverride:false } },
  totalGuests: 20,
  announcement: null,     // { text, color }
  transitionLock: false,
  adminLog: [],
  lastCommandIds: [],
  round: { id: 0, pointsApplied: false, resultReady: false, winner: null },
  flowError: null,
  autoMode: false,
};

let playerCounter = 1;
let wsCounter = 1;

const STATE_STORE_KEY = process.env.STATE_STORE_KEY || 'lun:state:v1';
const STATE_FILE = process.env.STATE_FILE || path.join(__dirname, '.data', 'state.json');
const UPSTASH_URL = process.env.UPSTASH_REDIS_REST_URL || '';
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const FIREBASE_DATABASE_URL = process.env.FIREBASE_DATABASE_URL || process.env.FIREBASE_RTDB_URL || '';
let saveTimer = null;
let saveInFlight = false;
let pendingSave = false;

function stateForPersistence() {
  return {
    state,
    playerCounter,
    savedAt:Date.now(),
  };
}

function clamp01(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function purgeCancelledPlanoState() {
  state.gamesPlayed = Array.isArray(state.gamesPlayed)
    ? state.gamesPlayed.filter(id => id !== 'plano')
    : [];
  if (state.activeGame === 'PLANO SECUENCIA' || state.gameState?.type === 'plano') {
    state.activeGame = null;
    state.gameState = {};
    state.planoMedia = { frame:null, photos:[], camera:{ connected:false, lastSeenAt:null, manualOverride:false } };
    const phase = normalizePhase(state.phase);
    if (['GAME_INTRO', 'GAME_ACTIVE', 'RESULTS'].includes(phase)) state.phase = 'HUB';
  }
  state.players.forEach(p => {
    if (p.teamGameId === 'plano') {
      p.team = null;
      p.teamGameId = null;
    }
  });
}

function restorePersistedState(payload) {
  if (!payload?.state || typeof payload.state !== 'object') return false;
  state = {
    ...state,
    ...payload.state,
    transitionLock:false,
    flowError:null,
  };
  state.players = Array.isArray(state.players) ? state.players.map(p => ({ ...p, connected:false, socketId:null })) : [];
  purgeCancelledPlanoState();
  state.audio = {
    masterVolume: clamp01(state.audio?.masterVolume ?? .85),
    musicVolume: clamp01(state.audio?.musicVolume ?? .36),
    sfxVolume: clamp01(state.audio?.sfxVolume ?? .78),
    muted: !!state.audio?.muted,
  };
  if (state.gameState?.type === 'contrabando') contrabandoNormalizeState(state.gameState);
  else state.contrabandoGame = null;
  if (state.gameState?.type === 'mentiroso') {
    try { mentirosoNormalize(state.gameState); }
    catch (err) {
      state.gameState = {};
      state.activeGame = null;
      state.phase = normalizePhase(state.phase) === 'GAME_ACTIVE' ? 'HUB' : state.phase;
      addAdminLog(`Mentiroso persistido descartado: ${err.message}`, 'warn');
    }
  }
  if (state.gameState?.type === 'caso') {
    try { casoEnsure(); }
    catch (err) {
      state.gameState = {};
      state.activeGame = null;
      state.phase = normalizePhase(state.phase) === 'GAME_ACTIVE' ? 'HUB' : state.phase;
      addAdminLog(`Caso Cerrado persistido descartado: ${err.message}`, 'warn');
    }
  }
  state.lastCommandIds = [];
  playerCounter = Math.max(payload.playerCounter || 1, ...state.players.map(p => {
    const n = String(p.id || '').match(/^p(\d+)$/);
    return n ? Number(n[1]) + 1 : 1;
  }));
  return true;
}

async function redisCommand(command, ...args) {
  if (!UPSTASH_URL || !UPSTASH_TOKEN || typeof fetch !== 'function') return null;
  const res = await fetch(UPSTASH_URL, {
    method:'POST',
    headers:{ Authorization:`Bearer ${UPSTASH_TOKEN}`, 'Content-Type':'application/json' },
    body:JSON.stringify([command, ...args]),
  });
  if (!res.ok) throw new Error(`Redis ${command} fallo: ${res.status}`);
  return res.json();
}

function firebaseStateUrl() {
  if (!FIREBASE_DATABASE_URL) return null;
  const base = FIREBASE_DATABASE_URL.replace(/\/+$/, '');
  return `${base}/${encodeURIComponent(STATE_STORE_KEY)}.json`;
}

async function firebaseLoadState() {
  const url = firebaseStateUrl();
  if (!url || typeof fetch !== 'function') return null;
  const res = await fetch(url);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Firebase GET fallo: ${res.status}`);
  return res.json();
}

async function firebaseSaveState(payload) {
  const url = firebaseStateUrl();
  if (!url || typeof fetch !== 'function') return;
  const res = await fetch(url, {
    method:'PUT',
    headers:{ 'Content-Type':'application/json' },
    body:JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Firebase PUT fallo: ${res.status}`);
}

async function loadPersistentState() {
  try {
    if (UPSTASH_URL && UPSTASH_TOKEN) {
      const data = await redisCommand('GET', STATE_STORE_KEY);
      const raw = data?.result;
      if (raw && restorePersistedState(typeof raw === 'string' ? JSON.parse(raw) : raw)) {
        addAdminLog('Estado cargado desde Redis remoto', 'info');
        return;
      }
    }
    if (FIREBASE_DATABASE_URL) {
      const data = await firebaseLoadState();
      if (data && restorePersistedState(data)) {
        addAdminLog('Estado cargado desde Firebase Realtime Database', 'info');
        return;
      }
    }
    const raw = await fs.readFile(STATE_FILE, 'utf8').catch(() => null);
    if (raw && restorePersistedState(JSON.parse(raw))) {
      addAdminLog('Estado cargado desde archivo local', 'info');
    }
  } catch (err) {
    addAdminLog(`No se pudo cargar estado persistente: ${err.message}`, 'warn');
  }
}

async function savePersistentStateNow() {
  const snapshot = stateForPersistence();
  const payload = JSON.stringify(snapshot);
  try {
    if (UPSTASH_URL && UPSTASH_TOKEN) {
      await redisCommand('SET', STATE_STORE_KEY, payload);
      return;
    }
    if (FIREBASE_DATABASE_URL) {
      await firebaseSaveState(snapshot);
      return;
    }
    await fs.mkdir(path.dirname(STATE_FILE), { recursive:true });
    await fs.writeFile(STATE_FILE, payload, 'utf8');
  } catch (err) {
    addAdminLog(`No se pudo guardar estado persistente: ${err.message}`, 'warn');
  }
}

function scheduleStateSave() {
  pendingSave = true;
  if (saveTimer) return;
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    if (saveInFlight) return scheduleStateSave();
    if (!pendingSave) return;
    pendingSave = false;
    saveInFlight = true;
    await savePersistentStateNow();
    saveInFlight = false;
    if (pendingSave) scheduleStateSave();
  }, 700);
}

const SessionManager = {
  canJoin() {
    return normalizePhase(state.phase) !== 'STANDBY';
  },
  connectedPlayers() {
    return state.players.filter(p => p.connected);
  },
  allPlayers() {
    return state.players;
  },
  join(name) {
    const cleanName = String(name || '').trim().slice(0, 24);
    if (!cleanName) throw makeFlowError('Nombre requerido');
    if (!this.canJoin()) throw makeFlowError('session_closed', 403);
    const existing = state.players.find(p => p.name.toLowerCase() === cleanName.toLowerCase());
    if (existing) {
      existing.connected = true;
      existing.lastSeenAt = Date.now();
      return { player:existing, rejoin:true };
    }
    const player = { id:`p${playerCounter++}`, name:cleanName, team:null, teamGameId:null, points:0, connected:true, socketId:null, joinedAt:Date.now(), lastSeenAt:Date.now() };
    state.players.push(player);
    return { player, rejoin:false };
  },
  markConnected(playerId, socketId=null) {
    const p = state.players.find(pl => pl.id === playerId);
    if (!p) return null;
    p.connected = true;
    p.socketId = socketId;
    p.lastSeenAt = Date.now();
    return p;
  },
  markDisconnected(playerId) {
    const p = state.players.find(pl => pl.id === playerId);
    if (p) p.connected = false;
  },
};
const wsClients = new Map(); // socketId → { ws, playerId, role }

// ═══════════════════════════════════════════════════════════
// UTILIDADES
// ═══════════════════════════════════════════════════════════
function getLocalIP() {
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const iface of (ifaces[name] || [])) {
      if (iface.family === 'IPv4' && !iface.internal) return iface.address;
    }
  }
  return 'localhost';
}

function assignTeam() {
  const counts = { rojo:0, azul:0, amarillo:0, verde:0 };
  state.players.forEach(p => { if (p.team) counts[p.team] = (counts[p.team]||0) + 1; });
  return TEAM_ORDER.reduce((a, b) => counts[a] <= counts[b] ? a : b);
}

function gameRequiresTeams(gameOrId) {
  const game = typeof gameOrId === 'string' ? gameByIdOrName(gameOrId) : gameOrId;
  return !!game && ['contrabando','examen'].includes(game.id);
}

function clearPlayerTeams() {
  state.players.forEach(p => {
    p.team = null;
    p.teamGameId = null;
  });
}

function assignTeamsForGame(gameOrId) {
  const game = typeof gameOrId === 'string' ? gameByIdOrName(gameOrId) : gameOrId;
  if (!gameRequiresTeams(game)) {
    clearPlayerTeams();
    return [];
  }
  const connected = connectedPlayers().slice().sort((a,b) => (a.joinedAt || 0) - (b.joinedAt || 0));
  if (connected.length < 2) throw makeFlowError(`${game.name} necesita al menos 2 jugadores para generar equipos.`);
  const teamCount = Math.min(TEAM_ORDER.length, Math.max(2, connected.length));
  connected.forEach((p, idx) => {
    p.team = TEAM_ORDER[idx % teamCount];
    p.teamGameId = game.id;
  });
  state.players.filter(p => !p.connected).forEach(p => {
    p.team = null;
    p.teamGameId = null;
  });
  return TEAM_ORDER.slice(0, teamCount).map(team => ({
    team,
    players:connected.filter(p => p.team === team).map(p => ({ id:p.id, name:p.name })),
  }));
}

function broadcast(msg, excludeId = null) {
  const data = JSON.stringify(msg);
  for (const [id, c] of wsClients) {
    if (id !== excludeId && c.ws.readyState === 1) {
      try { c.ws.send(data); } catch {}
    }
  }
}

function sendToRole(role, msg) {
  const data = JSON.stringify(msg);
  for (const [, c] of wsClients) {
    if (c.role === role && c.ws.readyState === 1) {
      try { c.ws.send(data); } catch {}
    }
  }
}

function sendToPlayer(playerId, msg) {
  const data = JSON.stringify(msg);
  for (const [, c] of wsClients) {
    if (c.playerId === playerId && c.ws.readyState === 1) {
      try { c.ws.send(data); } catch {}
    }
  }
}

function getPublicState() {
  return {
    phase:       state.phase,
    players:     state.players.map(p => ({ id:p.id, name:p.name, team:p.team, teamGameId:p.teamGameId, points:p.points, connected:p.connected })),
    vote:        state.vote,
    activeGame:  state.activeGame,
    gamesPlayed: state.gamesPlayed,
    music:       state.music,
    audio:       state.audio || { masterVolume:.85, musicVolume:.36, sfxVolume:.78, muted:false },
    totalGuests: state.totalGuests,
    announcement:state.announcement,
    gameState:   safeGameState(),
    contrabandoGame: state.gameState?.type === 'contrabando' ? safeGameState() : null,
    games:       GAMES_CATALOG,
    session:     {
      open: SessionManager.canJoin(),
      totalPlayers: SessionManager.allPlayers().length,
      connectedPlayers: SessionManager.connectedPlayers().length,
    },
    flow:        FLOW,
    transitionLock: !!state.transitionLock,
    adminLog:    state.adminLog || [],
    round:       state.round || { id:0, pointsApplied:false, resultReady:false, winner:null },
    flowError:   state.flowError || null,
    autoMode:    !!state.autoMode,
    recommendedAction: getRecommendedAction(),
  };
}

function getAdminState() {
  return {
    ...getPublicState(),
    ip:getLocalIP(),
    port:PORT,
    adminPw:ADMIN_PASSWORD,
    gameState: state.gameState || {},
    impostorAdmin: state.gameState?.type === 'impostor' ? impostorAdminState(state.gameState) : null,
    examenAdmin: state.gameState?.type === 'examen' ? examenAdminState() : null,
  };
}

function safeGameState() {
  const gs = state.gameState;
  if (!gs?.type) return {};
  if (gs.type === 'plano') {
    purgeCancelledPlanoState();
    return {};
  }
  // Never expose impostor identity in public state
  if (gs.type === 'impostor') {
    return impostorPublicState(gs);
  }
  if (gs.type === 'pintamonas') {
    const reveal = gs.status === 'PINTAMONAS_ROUND_END' || gs.status === 'PINTAMONAS_GAME_END';
    const wlen = gs.word ? gs.word.replace(/[^a-zA-ZñÑáéíóúÁÉÍÓÚ]/g, '').length : 0;
    return {
      type:'pintamonas',
      status:gs.status,
      round:gs.round, totalRounds:gs.totalRounds,
      drawerId:gs.drawerId, drawerName:gs.drawerName,
      category:(gs.hints?.category || reveal) ? gs.category : null,
      firstLetter:(gs.hints?.first || reveal) && gs.word ? gs.word[0].toUpperCase() : null,
      wordLength:(gs.hints?.length || reveal) ? wlen : null,
      word: reveal ? (gs.display || gs.word) : null,
      hits:Object.keys(gs.guesses || {}).length,
      totalGuessers:pintaGuesserCount(),
      genEndsAt:gs.genEndsAt, prepEndsAt:gs.prepEndsAt, endsAt:gs.endsAt, roundEndsAt:gs.roundEndsAt, lobbyEndsAt:gs.lobbyEndsAt,
      chat:(gs.chat || []).slice(-40),
      guessers:Object.values(gs.guesses || {}).sort((a,b)=>a.rank-b.rank),
      standings:gs.lastStandings || pintaStandings(gs),
      finalStandings:gs.finalStandings || null,
      lastRoundDeltas:gs.lastRoundDeltas || null,
      strokeCount:(gs.strokes || []).length,
    };
  }
  // Mentiroso - soporte de partida fisica
  if (gs.type === 'mentiroso') {
    return mentirosoPublicState(gs);
  }
  // Caso cerrado — hide role assignments
  if (gs.type === 'caso') {
    return casoPublicState(gs);
  }
  // Contrabando — share item and submissions
  if (gs.type === 'contrabando') {
    return {
      type:'contrabando',
      phase:gs.phase,
      status:gs.status || gs.phase,
      item:gs.item,
      itemsByTeam:gs.itemsByTeam || {},
      extrasByTeam:gs.extrasByTeam || {},
      objectiveIndex:gs.objectiveIndex || 0,
      totalObjectives:gs.objectives?.length || 0,
      timerEnd:gs.timerEnd,
      prepEndsAt:gs.prepEndsAt || null,
      totalEndsAt:gs.totalEndsAt || null,
      durationMs:CONTRABANDO_DURATION_MS,
      winner:gs.winner,
      payoutApplied:!!gs.payoutApplied,
      endedAt:gs.endedAt || null,
      teams:gs.teams || [],
      captains:gs.captains || {},
      captainVoteCounts:Object.fromEntries((gs.teams || []).map(t => [t.id, contrabandoCaptainVoteRows(gs, t.id)])),
      scores:gs.scores || {},
      boxes:gs.boxes || {},
      bonus:gs.bonus || null,
      event:gs.event || null,
      teamProgress:gs.teamProgress || {},
      activity:(gs.activity || []).slice(-12),
      submissions:(gs.submissions || []).slice(-24).map(s=>({
        id:s.id,
        team:s.team,
        teamName:s.teamName,
        name:s.name,
        valid:s.valid,
        points:s.points || 0,
        rank:s.rank || null,
        breakdown:s.breakdown || null,
        recipientsCount:s.recipients?.length || 0,
        recipients:(s.recipients || []).map(p => ({ id:p.id, name:p.name, team:p.team, total:p.total || 0 })),
      })),
      // NUEVO
      missionByTeam: gs.missionByTeam || {},
      missionDeadline: gs.missionDeadline || {},
      tokens: gs.tokens || {},
      doubleNextByTeam: gs.doubleNextByTeam || {},
      blockedNextByTeam: gs.blockedNextByTeam || {},
      shieldByTeam: gs.shieldByTeam || {},
      leaderId: gs.leaderId || null,
      leaderHistory: (gs.leaderHistory || []).slice(-5),
      finalRush: !!gs.finalRush,
      finalRushMs: CONTRABANDO_FINAL_RUSH_MS,
      priorityMission: gs.priorityMission || null,
      marketWindowEndsAt: gs.marketWindowEndsAt || null,
      marketActions: CONTRABANDO_MARKET_ACTIONS,
      sfx: gs.sfx || null,
      logs:(gs.logs || gs.activity || []).slice(-16),
      deliveries:(gs.deliveries || gs.submissions || []).slice(-24),
      currentMission:gs.currentMission || { byTeam:{} },
      missions:(gs.missions || []).slice(-30),
      nextSafeAction:contrabandoNextSafeAction(gs).label,
      nextSafeActionId:contrabandoNextSafeAction(gs).action,
    };
  }
  // Plano secuencia — share scene info
  if (gs.type === 'plano') {
    const media = state.planoMedia || {};
    return {
      type:'plano',
      phase:gs.phase,
      gameId:gs.gameId,
      roundId:gs.roundId,
      scene:gs.scene,
      reference:gs.reference || gs.scene,
      timerEnd:gs.timerEnd,
      currentTeam:gs.currentTeam,
      teamOrder:gs.teamOrder || [],
      teamIdx:gs.teamIdx || 0,
      teams:gs.teams || [],
      scores:gs.scores || {},
      judges:gs.judges || {},
      judgeIds:gs.judgeIds || [],
      judgeVoteCount:Object.keys(gs.judgeVotes?.[gs.currentTeam] || {}).length,
      captures:gs.captures || [],
      bestPhoto:gs.bestPhoto || null,
      winner:gs.winner || null,
      lastScoredTeam:gs.lastScoredTeam || null,
      camera:media.camera || { connected:false, lastSeenAt:null, manualOverride:false },
      cameraLive:planoCameraLive(),
      lastFrameAt:media.frame?.ts || null,
    };
  }
  // Último examen — share rosco state
  if (gs.type === 'examen') {
    return examenPublicState() || { type:'examen' };
  }
  return {};
}

function sanitizeVotes(votes) {
  if (!votes) return {};
  const tally = {};
  Object.values(votes).forEach(tid => { tally[tid] = (tally[tid]||0) + 1; });
  return tally;
}

function shuffleGames(games) {
  const copy = games.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function gameByIdOrName(value) {
  const needle = String(value || '').trim().toLowerCase();
  if (!needle) return null;
  return GAMES_CATALOG.find(g => g.id === needle || g.name.toLowerCase() === needle) || null;
}

function markGamePlayed(game) {
  if (game && !state.gamesPlayed.includes(game.id)) state.gamesPlayed.push(game.id);
}

function nextVoteGames() {
  const played = new Set(state.gamesPlayed);
  const normalLeft = GAMES_CATALOG.filter(g => !g.final && !played.has(g.id));
  if (normalLeft.length) return shuffleGames(normalLeft).slice(0, Math.min(VOTE_OPTION_COUNT, normalLeft.length));

  const finalGame = GAMES_CATALOG.find(g => g.final);
  return finalGame ? [finalGame] : [];
}

function voteOptionForGame(g) {
  return {
    id: g.id,
    label: g.name,
    count: 0,
    voterIds: [],
    color: g.color,
    tag: g.tag,
    final: !!g.final,
  };
}

function playerPrivateState(playerId) {
  const gs = state.gameState;
  if (!gs?.type) return {};
  if (gs.type === 'plano') {
    purgeCancelledPlanoState();
    return {};
  }
  if (gs.type === 'impostor') {
    return impostorPrivateState(playerId, gs);
  }
  if (gs.type === 'pintamonas') {
    const isDrawer = gs.drawerId === playerId;
    const reveal = gs.status === 'PINTAMONAS_ROUND_END' || gs.status === 'PINTAMONAS_GAME_END';
    return {
      type:'pintamonas',
      status:gs.status,
      isDrawer,
      word:(isDrawer || reveal) ? (gs.display || gs.word) : null,
      category:(isDrawer || gs.hints?.category || reveal) ? gs.category : null,
      hasGuessed:!!gs.guesses?.[playerId],
      myResult:gs.guesses?.[playerId] || null,
      round:gs.round, totalRounds:gs.totalRounds,
      drawerName:gs.drawerName,
    };
  }
  if (gs.type === 'mentiroso') {
    return mentirosoPrivateState(playerId, gs);
  }
  if (gs.type === 'caso') {
    return casoPrivateState(playerId, gs);
  }
  if (gs.type === 'contrabando') {
    const team = state.players.find(p=>p.id===playerId)?.team;
    const isCovertAgent = team && gs.covertAgentByTeam?.[team] === playerId;
    const mission = team ? gs.missionByTeam?.[team] : null;
    const myItem = gs.itemsByTeam?.[team] || gs.item;
    const myExtra = gs.extrasByTeam?.[team] || null;
    const myCaptainId = team ? contrabandoTeamCaptainId(gs, team) : null;
    const myCaptainName = myCaptainId ? (state.players.find(p => p.id === myCaptainId)?.name || null) : null;
    const myCaptainRows = team ? contrabandoCaptainVoteRows(gs, team) : [];
    const myCaptainVote = team ? (gs.captainVotes?.[team]?.[playerId] || null) : null;
    // Si la misión es encubierta, sólo el agente ve el objeto real
    const hiddenForNonAgents = mission?.id === 'covert' && !isCovertAgent;
    return {
      type:'contrabando',
      phase:gs.phase,
      status:gs.status || gs.phase,
      item:gs.item,
      myItem: hiddenForNonAgents ? { emoji:'🕵️', objeto:'Solo el agente conoce el objetivo. ¡Escúchale!' } : myItem,
      myExtra: hiddenForNonAgents ? null : myExtra,
      timerEnd:gs.timerEnd,
      winner:gs.winner,
      myTeam:team,
      myTeamName:(gs.teams || []).find(t=>t.id===team)?.name || CONTRABANDO_TEAM_NAMES[team] || team,
      myBox:gs.boxes?.[team] || null,
      myCaptainId,
      myCaptainName,
      isCaptain:!!myCaptainId && myCaptainId === playerId,
      captainCandidates:myCaptainRows,
      myCaptainVote,
      scores:gs.scores || {},
      bonus:gs.bonus || null,
      event:gs.event || null,
      objectiveIndex:gs.objectiveIndex || 0,
      totalObjectives:gs.objectives?.length || 0,
      prepEndsAt:gs.prepEndsAt || null,
      totalEndsAt:gs.totalEndsAt || null,
      durationMs:CONTRABANDO_DURATION_MS,
      myProgress:gs.teamProgress?.[team] || null,
      mySubmission:[...(gs.submissions || [])].reverse().find(s=>s.team===team) || null,
      // NUEVO
      myMission: mission || null,
      myMissionDeadline: team ? (gs.missionDeadline?.[team] || null) : null,
      isCovertAgent,
      myTokens: team ? (gs.tokens?.[team] || 0) : 0,
      tokens: gs.tokens || {},
      marketActions: CONTRABANDO_MARKET_ACTIONS,
      marketWindowEndsAt: gs.marketWindowEndsAt || null,
      doubleNextActive: team ? !!gs.doubleNextByTeam?.[team] : false,
      shieldActive: team ? !!gs.shieldByTeam?.[team] : false,
      revealedNext: team && gs.revealedNextByTeam?.[team]
        ? (gs.objectives?.[(gs.teamProgress?.[team]?.index || 0) + 1]?.itemsByTeam?.[team] || null)
        : null,
      blockedBy: Object.entries(gs.blockedNextByTeam || {}).find(([by, target]) => target === team)?.[0] || null,
      teams: gs.teams || [],
      leaderId: gs.leaderId || null,
      finalRush: !!gs.finalRush,
      priorityMission: gs.priorityMission || null,
      sfx: gs.sfx || null,
    };
  }
  if (gs.type === 'plano') {
    const player = state.players.find(p=>p.id===playerId);
    const team = player?.team;
    const isDirector = gs.directors?.[team] === playerId;
    const isJudge = (gs.judgeIds || []).includes(playerId);
    const judgeVote = gs.judgeVotes?.[gs.currentTeam]?.[playerId] || null;
    return {
      type:'plano',
      phase:gs.phase,
      scene:gs.scene,
      reference:gs.reference || gs.scene,
      isDirector,
      isJudge,
      judgeVote,
      myTeam:team,
      currentTeam:gs.currentTeam,
      isActiveTeam:team === gs.currentTeam,
      timerEnd:gs.timerEnd,
      scores:gs.scores || {},
      captures:gs.captures || [],
    };
  }
  if (gs.type === 'examen') {
    const team = state.players.find(p=>p.id===playerId)?.team;
    const myLetters = gs.teamLetters?.[team]||[];
    const activeLetter = gs.activeLetter;
    const isMyTurn = myLetters.includes(activeLetter) && gs.currentTeam === team;
    return { type:'examen', phase:gs.phase, myLetters, activeLetter, isMyTurn, currentTeam:gs.currentTeam, answered:gs.answered, skipped:gs.skipped };
  }
  return {};
}

function pushState() {
  scheduleStateSave();
  broadcast({ type:'state', data: getPublicState() });
  sendToRole('admin', { type:'admin_state', data:getAdminState() });
  pushPrivateStates();
}

function pushPrivateStates() {
  for (const p of state.players) {
    if (!p.id) continue;
    const ps = playerPrivateState(p.id);
    if (ps.type) sendToPlayer(p.id, { type:'player_state', data:ps });
  }
}

function normalizePhase(phase) {
  return PHASE_ALIASES[phase] || phase;
}

function addAdminLog(message, level='info') {
  if (!state.adminLog) state.adminLog = [];
  state.adminLog.unshift({ ts: Date.now(), message, level, phase: state.phase });
  state.adminLog = state.adminLog.slice(0, 120);
}

function makeFlowError(message, status=400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function assertCanTransition(nextPhase, opts={}) {
  const from = normalizePhase(state.phase);
  const to = normalizePhase(nextPhase);
  if (!FLOW[to]) throw makeFlowError(`Fase invalida: ${nextPhase}`);
  if (opts.force) return to;
  const allowed = FLOW[from]?.allowedNext || [];
  if (!allowed.includes(to)) {
    throw makeFlowError(`No puedes pasar de ${from} a ${to}. Accion recomendada: ${getRecommendedAction().label}`);
  }
  return to;
}

function setPhase(nextPhase, opts={}) {
  const to = assertCanTransition(nextPhase, opts);
  state.phase = to;
  return to;
}

function connectedPlayers() {
  return SessionManager.connectedPlayers();
}

function selectedGame() {
  return gameByIdOrName(state.activeGame) || gameByIdOrName(state.round?.winner?.id || state.round?.winner?.label);
}

function hasRoundResult() {
  const gs = state.gameState || {};
  return !!(gs.lastRoundDeltas || gs.result || gs.winner || gs.veredicto || gs.phase === 'end' || gs.phase === 'won' || state.round?.resultReady);
}

function getRecommendedAction() {
  const phase = normalizePhase(state.phase);
  const hasGame = !!state.activeGame;
  const hasVote = !!state.vote;
  const voteOpen = !!state.vote?.open;
  const playerCount = connectedPlayers().length;
  if (state.transitionLock) return { action:'wait', label:'Transicion en curso', danger:false };
  if (phase === 'STANDBY') return { action:'start_session', label:'Abrir sesion de jugadores', danger:false };
  if (phase === 'JOIN_SESSION' && playerCount > 0) return { action:'hub', label:'Entrar al hub', danger:false };
  if (phase === 'JOIN_SESSION') return { action:'hub', label:'Entrar al hub sin jugadores', danger:true };
  if (phase === 'HUB' && hasGame && state.vote && !state.vote.open) return { action:'intro', label:'Lanzar intro del juego ganador', danger:false };
  if (phase === 'HUB') return { action:'open_vote', label:'Abrir El Pueblo Decide', danger:false };
  if (phase === 'VOTING' && voteOpen) return { action:'close_vote', label:'Cerrar votacion y volver al hub', danger:false };
  if (phase === 'VOTING' && hasGame) return { action:'intro', label:'Lanzar intro del juego ganador', danger:false };
  if (phase === 'TEAM_REVEAL') return { action:'intro', label:'Lanzar intro del juego', danger:false };
  if (phase === 'GAME_INTRO') return { action:'start_game', label:'Empezar juego', danger:false };
  if (phase === 'GAME_ACTIVE') return { action:'finish_game', label:'Terminar juego y mostrar resultados', danger:false };
  if (phase === 'RESULTS' && !state.round?.pointsApplied) return { action:'apply_points', label:'Aplicar puntos', danger:false };
  if (phase === 'RESULTS') return { action:'hub', label:'Volver al hub', danger:false };
  if (phase === 'RANKING') return { action:'hub', label:'Volver al hub', danger:false };
  if (phase === 'AWARDS') return { action:'showcase', label:'Mostrar cierre', danger:false };
  if (phase === 'SHOWCASE') return { action:'standby', label:'Volver a standby', danger:false };
  return { action:'safe_reset', label:'Safe reset', danger:true };
}

function rememberCommand(commandId) {
  if (!commandId) return false;
  if (!state.lastCommandIds) state.lastCommandIds = [];
  if (state.lastCommandIds.includes(commandId)) return true;
  state.lastCommandIds.unshift(commandId);
  state.lastCommandIds = state.lastCommandIds.slice(0, 80);
  return false;
}

function runAdminCommand(req, res, label, fn) {
  const commandId = req.body?.commandId;
  if (rememberCommand(commandId)) {
    return res.json({ ok:true, duplicate:true, state:getPublicState() });
  }
  if (state.transitionLock) {
    const message = 'Transicion en curso. Espera un segundo antes de lanzar otra accion.';
    state.flowError = { message, ts:Date.now(), phase:state.phase };
    addAdminLog(message, 'warn');
    pushState();
    return res.status(409).json({ error:message, phase:state.phase, recommendedAction:getRecommendedAction() });
  }
  state.transitionLock = true;
  state.flowError = null;
  try {
    const payload = fn() || {};
    addAdminLog(label, 'info');
    state.transitionLock = false;
    pushState();
    res.json({ ok:true, ...payload, state:getPublicState() });
  } catch (err) {
    const message = err.message || 'Accion no permitida';
    state.flowError = { message, ts:Date.now(), phase:state.phase };
    addAdminLog(`FALLO: ${message}`, 'error');
    state.transitionLock = false;
    pushState();
    res.status(err.status || 400).json({ error:message, phase:state.phase, recommendedAction:getRecommendedAction() });
  }
}

function safeReset() {
  state.phase = 'STANDBY';
  state.vote = null;
  state.activeGame = null;
  state.gameState = {};
  state.contrabandoGame = null;
  state.announcement = null;
  state.transitionLock = false;
  state.flowError = null;
  state.autoMode = false;
  state.round = { ...(state.round || {}), resultReady:false, winner:null };
  clearPlayerTeams();
}

function hardReset() {
  const tg = state.totalGuests;
  const log = state.adminLog || [];
  state = {
    phase:'STANDBY',
    players:[],
    vote:null,
    activeGame:null,
    gamesPlayed:[],
    music:{current:null,suggestions:[]},
    audio:{ masterVolume:.85, musicVolume:.36, sfxVolume:.78, muted:false },
    gameState:{},
    contrabandoGame:null,
    totalGuests:tg,
    announcement:null,
    transitionLock:false,
    adminLog:log,
    lastCommandIds:[],
    round:{ id:0, pointsApplied:false, resultReady:false, winner:null },
    flowError:null,
    autoMode:false,
  };
  playerCounter = 1;
}

function ensureSelectedGame() {
  const game = selectedGame();
  if (!game) throw makeFlowError('No hay juego seleccionado.');
  return game;
}

function ensurePlayersForTeams(game=selectedGame()) {
  if (!gameRequiresTeams(game)) throw makeFlowError(`${game?.name || 'Este juego'} no necesita equipos.`);
  if (connectedPlayers().length < 2) throw makeFlowError('No hay jugadores suficientes para repartir equipos.');
  return assignTeamsForGame(game);
}

function startSelectedGame() {
  const game = ensureSelectedGame();
  const count = connectedPlayers().length;
  if (game.id === 'impostor' && count < 3) throw makeFlowError('El Impostor necesita al menos 3 jugadores conectados.');
  if (['contrabando','examen'].includes(game.id) && count < 2) throw makeFlowError(`${game.name} necesita al menos 2 jugadores conectados.`);
  if (game.id === 'caso' && count < 5) throw makeFlowError('Caso Cerrado necesita al menos 5 jugadores conectados.');
  if (game.id === 'mentiroso' && count < 3) throw makeFlowError('El Mentiroso necesita al menos 3 jugadores conectados.');
  if (['pintamonas'].includes(game.id) && count < 2) throw makeFlowError(`${game.name} necesita al menos 2 jugadores conectados.`);
  state.gameState.pointsSnapshot = {};
  state.players.forEach(p => { state.gameState.pointsSnapshot[p.id] = p.points || 0; });
  state.activeGame = game.name;
  if (gameRequiresTeams(game)) assignTeamsForGame(game);
  else clearPlayerTeams();
  markGamePlayed(game);
  if (game.id === 'impostor') startImpostor();
  else if (game.id === 'pintamonas') startPintamonas();
  else if (game.id === 'mentiroso') startMentiroso();
  else if (game.id === 'caso') startCaso();
  else if (game.id === 'contrabando') startContrabando();
  else if (game.id === 'examen') startExamen();
  else state.gameState = { type:game.id, pointsSnapshot:state.gameState.pointsSnapshot || {}, startedAt:Date.now() };
}

function snapshotResults() {
  const snap = state.gameState.pointsSnapshot || {};
  const deltas = state.players.map(p => ({
    id:p.id,
    name:p.name,
    team:p.team,
    delta:(p.points||0)-(snap[p.id]||0),
    total:p.points||0,
  })).sort((a,b) => b.delta-a.delta);
  state.gameState.lastRoundDeltas = deltas;
  state.round = { ...(state.round || {}), resultReady:true };
  return deltas;
}

function simulatePlayers(count=20) {
  for (let i=0; i<count; i++) {
    const id = `sim-${i+1}`;
    const existing = state.players.find(p => p.id === id);
    if (existing) {
      existing.connected = true;
      existing.simulated = true;
      existing.socketId = null;
      existing.joinedAt = existing.joinedAt || Date.now();
      continue;
    }
    state.players.push({
      id,
      name:`Jugador ${i+1}`,
      team: null,
      teamGameId: null,
      points: Math.floor(Math.random()*40),
      connected:true,
      socketId:null,
      joinedAt:Date.now(),
      simulated:true,
    });
  }
}

function simulateVotes() {
  if (!state.vote?.open) throw makeFlowError('No hay votacion abierta para simular votos.');
  state.vote.options.forEach(o => { o.count = 0; o.voterIds = []; });
  state.vote.total = 0;
  connectedPlayers().forEach((p, idx) => {
    const opt = state.vote.options[idx % state.vote.options.length];
    opt.voterIds.push(p.id);
    opt.count++;
    state.vote.total++;
  });
}

function simulatePoints() {
  state.players.forEach(p => { if (p.connected) p.points = (p.points||0) + Math.floor(5 + Math.random()*35); });
  state.round = { ...(state.round || {}), pointsApplied:true };
}

function simulateCaso(action='start') {
  if (action === 'players' || action === 'start') simulatePlayers(Math.max(8, state.players.length));
  if (action === 'players') return state.gameState?.type === 'caso' ? casoPublicState(state.gameState) : { players:connectedPlayers().length };
  if (state.gameState?.type !== 'caso' || action === 'start') {
    state.activeGame = 'CASO CERRADO';
    state.phase = 'GAME_ACTIVE';
    state.players.forEach(p => { if (p.connected) state.gameState.pointsSnapshot = { ...(state.gameState.pointsSnapshot || {}), [p.id]:p.points || 0 }; });
    startCaso();
  }
  const gs = casoEnsure();
  if (action === 'vote-guilty' || action === 'vote-innocent') {
    casoSetPhase(gs, 'CASO_VOTING');
    const vote = action === 'vote-guilty' ? 'GUILTY' : 'INNOCENT';
    (gs.roles.juryIds || []).forEach(id => { gs.veredictoVotes[id] = vote; });
    gs.veredicto = casoVerdict(gs);
  }
  if (action === 'result-guilty' || action === 'result-innocent') {
    casoSetPhase(gs, 'CASO_VOTING');
    const vote = action === 'result-guilty' ? 'GUILTY' : 'INNOCENT';
    (gs.roles.juryIds || []).forEach(id => { gs.veredictoVotes[id] = vote; });
    gs.veredicto = vote;
    gs.caso.isGuilty = vote === 'GUILTY';
    gs.caso.truth = vote;
    gs.truthRevealed = true;
    casoApplyPoints(gs);
    casoSetPhase(gs, 'CASO_RESULTS');
  }
  if (action === 'safe-reset') startCaso();
  state.players.filter(p=>p.connected).forEach(p => sendToPlayer(p.id, { type:'player_state', data:playerPrivateState(p.id) }));
  return casoPublicState(state.gameState);
}

function notifyActivePrivateState() {
  state.players.filter(p => p.connected).forEach(p => {
    const ps = playerPrivateState(p.id);
    if (ps?.type) sendToPlayer(p.id, { type:'player_state', data:ps });
  });
}

function recoverGame(action='reconstruct') {
  const gs = state.gameState || {};
  if (!gs.type && action !== 'hub') throw makeFlowError('No hay juego activo que recuperar.');
  if (action === 'hub') {
    state.gameState = {};
    state.activeGame = null;
    state.vote = null;
    setPhase('HUB', { force:true });
    return { recovered:'hub' };
  }
  if (action === 'reconstruct') {
    if (gs.type === 'mentiroso') mentirosoEnsure();
    else if (gs.type === 'caso') casoEnsure();
    else if (gs.type === 'contrabando') contrabandoNormalizeState(gs);
    else if (gs.type === 'impostor') impostorEnsureGame();
    else if (gs.type === 'pintamonas') gs.status = gs.status || 'PINTAMONAS_LOBBY';
    else if (gs.type === 'examen') gs.status = gs.status || gs.phase || 'rosco';
    notifyActivePrivateState();
    return { recovered:'reconstruct', type:gs.type };
  }
  if (action === 'restart_phase') {
    if (gs.type === 'caso') casoRepeatPhase();
    else if (gs.type === 'contrabando') contrabandoSetStatus(gs, gs.status || CONTRABANDO_STATUS.SETUP, { force:true });
    else if (gs.type === 'impostor') impostorSetStatus(gs, gs.status || 'IMPOSTOR_LOBBY', 0, { force:true, note:'Fase reiniciada' });
    else if (gs.type === 'pintamonas') gs.timerEnd = null;
    else if (gs.type === 'mentiroso') mentirosoScheduleChallengeClose(mentirosoEnsure());
    notifyActivePrivateState();
    return { recovered:'restart_phase', type:gs.type };
  }
  if (action === 'briefing') {
    if (gs.type === 'caso') casoSetPhase(casoEnsure(), 'CASO_PRIVATE_BRIEFING');
    else if (gs.type === 'contrabando') contrabandoSetStatus(gs, CONTRABANDO_STATUS.BRIEFING, { force:true });
    else if (gs.type === 'impostor') impostorSetStatus(gs, 'IMPOSTOR_ROLE_REVEAL', 0, { force:true, note:'Recovery briefing' });
    else if (gs.type === 'pintamonas') gs.status = 'PINTAMONAS_PREPARATION';
    else if (gs.type === 'mentiroso') mentirosoScheduleChallengeClose(mentirosoEnsure());
    notifyActivePrivateState();
    return { recovered:'briefing', type:gs.type };
  }
  if (action === 'lobby') {
    const game = gameByIdOrName(gs.type || state.activeGame);
    if (!game) throw makeFlowError('No se pudo identificar el juego para volver a lobby.');
    state.activeGame = game.name;
    if (game.id === 'impostor') startImpostor();
    else if (game.id === 'pintamonas') startPintamonas();
    else if (game.id === 'contrabando') startContrabando();
    else if (game.id === 'mentiroso') startMentiroso();
    else if (game.id === 'caso') startCaso();
    else if (game.id === 'examen') startExamen();
    setPhase('GAME_ACTIVE', { force:true });
    return { recovered:'lobby', type:game.id };
  }
  throw makeFlowError('Accion de recovery no valida.');
}

function stressTest(count=20) {
  const target = Math.max(5, Math.min(25, parseInt(count, 10) || 20));
  const started = Date.now();
  simulatePlayers(target);
  const before = getPublicState();
  state.players.filter(p => p.connected).forEach((p, idx) => {
    p.points = Math.max(0, (p.points || 0) + (idx % 4));
  });
  if (!state.vote) {
    state.vote = { title:'STRESS TEST', open:true, total:0, options:GAMES_CATALOG.slice(0,3).map(voteOptionForGame) };
  }
  simulateVotes();
  const after = getPublicState();
  return {
    players:connectedPlayers().length,
    durationMs:Date.now() - started,
    phase:after.phase,
    voteTotal:after.vote?.total || 0,
    stateSize:JSON.stringify(after).length,
    beforeSize:JSON.stringify(before).length,
  };
}

// ═══════════════════════════════════════════════════════════
// REST — COMPATIBILIDAD TV (endpoints que el tv.html original espera)
// ═══════════════════════════════════════════════════════════
app.get('/api/event/state', (req, res) => res.json({
  phase:       state.phase,
  players:     state.players.map(p=>({id:p.id,name:p.name,team:p.team,teamGameId:p.teamGameId,points:p.points,connected:p.connected})),
  vote:        state.vote,
  activeGame:  state.activeGame,
  gamesPlayed: state.gamesPlayed,
  totalGuests: state.totalGuests,
  announcement:state.announcement,
  gameState:   safeGameState(),
  games:       GAMES_CATALOG,
  session:     {
    open: SessionManager.canJoin(),
    totalPlayers: SessionManager.allPlayers().length,
    connectedPlayers: SessionManager.connectedPlayers().length,
  },
  flow:        FLOW,
  transitionLock: !!state.transitionLock,
  adminLog:    state.adminLog || [],
  round:       state.round || { id:0, pointsApplied:false, resultReady:false, winner:null },
  flowError:   state.flowError || null,
  recommendedAction: getRecommendedAction(),
}));

app.get('/api/spotify/status', (req, res) => res.json({
  current: state.music.current,
  activity: state.music.suggestions.slice(-8),
}));

app.get('/api/snapshot', (req, res) => res.json({
  livePlayers: state.players.filter(p=>p.connected),
  tvState: { guests: { total: state.totalGuests } },
}));

app.get('/api/photos', (req, res) => {
  const limit = Math.max(1, Math.min(60, Number(req.query.limit) || 12));
  const photos = (state.planoMedia?.photos || []).slice(-limit).reverse();
  res.json({ photos });
});

app.get('/api/qr', async (req, res) => {
  const ip = getLocalIP();
  const url = `http://${ip}:${PORT}/mobile`;
  try {
    const png = await QRCode.toBuffer(url, {
      width: parseInt(req.query.size||'360'), margin: 2,
      color: { light:'#f6f1e6ff', dark:'#1a1206ff' },
    });
    res.setHeader('Content-Type', 'image/png');
    res.send(png);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/state', (req, res) => res.json(getPublicState()));

app.get('/api/mobile-url', (req, res) => {
  const ip = getLocalIP();
  res.json({ url: `http://${ip}:${PORT}/mobile`, ip, port: PORT });
});

// ═══════════════════════════════════════════════════════════
// REST — JUGADORES
// ═══════════════════════════════════════════════════════════
app.post('/api/player/join', (req, res) => {
  try {
    const result = SessionManager.join(req.body.name);
    pushState();
    return res.json({ ok:true, player:result.player, rejoin:result.rejoin });
  } catch (err) {
    return res.status(err.status || 400).json({ error:err.message || 'Error al unirse' });
  }
});

app.post('/api/player/vote', (req, res) => {
  const { playerId, option } = req.body;
  if (!state.vote?.open) return res.status(400).json({ error: 'Sin votación activa' });
  const opt = state.vote.options.find(o => o.label === option);
  if (!opt) return res.status(400).json({ error: 'Opción inválida' });

  state.vote.options.forEach(o => {
    const i = (o.voterIds||[]).indexOf(playerId);
    if (i !== -1) { o.voterIds.splice(i,1); o.count=Math.max(0,o.count-1); state.vote.total=Math.max(0,state.vote.total-1); }
  });
  if (!opt.voterIds) opt.voterIds=[];
  opt.voterIds.push(playerId);
  opt.count++;
  state.vote.total++;
  pushState();
  res.json({ ok:true });
});

app.post('/api/player/suggest', (req, res) => {
  const { title, artist, addedBy } = req.body;
  if (!title) return res.status(400).json({ error: 'Título requerido' });
  state.music.suggestions.push({ title, artist:artist||'', addedBy:addedBy||'', at:Date.now() });
  if (state.music.suggestions.length > 60) state.music.suggestions.shift();
  pushState();
  res.json({ ok:true });
});

// ═══════════════════════════════════════════════════════════
// REST — ADMIN
// ═══════════════════════════════════════════════════════════
function requireAdmin(req, res, next) {
  const pw = req.headers['x-admin'] || req.body?.password;
  if (pw !== ADMIN_PASSWORD) return res.status(401).json({ error: 'No autorizado' });
  next();
}

app.get('/api/admin/state', requireAdmin, (req, res) => {
  res.json(getAdminState());
});

app.post('/api/admin/flow/action', requireAdmin, (req, res) => {
  const action = req.body?.action || getRecommendedAction().action;
  runAdminCommand(req, res, `Accion de flujo: ${action}`, () => {
    switch(action) {
      case 'start_session':
        setPhase('JOIN_SESSION', { force: normalizePhase(state.phase) === 'STANDBY' });
        state.activeGame = null;
        state.vote = null;
        state.gameState = {};
        return {};
      case 'hub':
        setPhase('HUB', { force:true });
        state.vote = null;
        state.gameState = {};
        return {};
      case 'open_vote': {
        const games = nextVoteGames();
        if (!games.length) throw makeFlowError('No hay juegos disponibles para votar.');
        setPhase('VOTING', { force: ['HUB','JOIN_SESSION','RESULTS','RANKING','STANDBY'].includes(normalizePhase(state.phase)) });
        const finalOnly = games.length === 1 && games[0].final;
        state.vote = { title: req.body.title || (finalOnly ? 'EL CIERRE DE LA NOCHE' : 'A QUE JUGAMOS?'), options:games.map(voteOptionForGame), open:true, total:0 };
        state.round = { id:(state.round?.id||0)+1, pointsApplied:false, resultReady:false, winner:null };
        return { options:state.vote.options };
      }
      case 'close_vote': {
        if (!state.vote?.open) throw makeFlowError('No hay votacion abierta.');
        state.vote.open = false;
        const winner = state.vote.options.reduce((a,b) => b.count>a.count ? b : a);
        state.activeGame = winner.label;
        state.round = { ...(state.round||{}), winner, pointsApplied:false, resultReady:false };
        setPhase('HUB');
        return { winner };
      }
      case 'open_lobby':
        ensureSelectedGame();
        setPhase('HUB', { force:true });
        return {};
      case 'team_reveal':
        ensurePlayersForTeams(ensureSelectedGame());
        setPhase('TEAM_REVEAL');
        return {};
      case 'intro':
        ensureSelectedGame();
        setPhase('GAME_INTRO');
        return {};
      case 'start_game':
        if (normalizePhase(state.phase) !== 'GAME_INTRO') throw makeFlowError('No se puede empezar sin pasar por GAME_INTRO.');
        startSelectedGame();
        setPhase('GAME_ACTIVE');
        return { game:state.activeGame };
      case 'finish_game': {
        if (normalizePhase(state.phase) !== 'GAME_ACTIVE') throw makeFlowError('No hay partida activa.');
        const deltas = state.gameState?.type === 'contrabando'
          ? (contrabandoFinish(state.gameState), state.gameState.lastRoundDeltas || [])
          : state.gameState?.type === 'mentiroso'
            ? (mentirosoFinish(state.gameState), state.gameState.lastRoundDeltas || [])
            : snapshotResults();
        setPhase('RESULTS');
        return { deltas };
      }
      case 'apply_points':
        if (normalizePhase(state.phase) !== 'RESULTS') throw makeFlowError('Solo puedes aplicar puntos desde RESULTS.');
        if (state.round?.pointsApplied) throw makeFlowError('Los puntos de esta ronda ya se aplicaron.');
        state.round = { ...(state.round||{}), pointsApplied:true };
        return {};
      case 'ranking':
        if (normalizePhase(state.phase) !== 'RESULTS') throw makeFlowError('No puedes mostrar ranking sin pasar por RESULTS.');
        setPhase('RANKING');
        return {};
      case 'standby':
        setPhase('STANDBY');
        state.vote = null;
        state.activeGame = null;
        state.gameState = {};
        state.announcement = null;
        return {};
      case 'awards':
        setPhase('AWARDS', { force: normalizePhase(state.phase) === 'RANKING' || normalizePhase(state.phase) === 'STANDBY' });
        return {};
      case 'showcase':
        setPhase('SHOWCASE');
        return {};
      case 'safe_reset':
        safeReset();
        return {};
      default:
        throw makeFlowError(`Accion desconocida: ${action}`);
    }
  });
});

app.post('/api/admin/test/:action', requireAdmin, (req, res) => {
  runAdminCommand(req, res, `Modo test: ${req.params.action}`, () => {
    if (req.params.action === 'players') { simulatePlayers(parseInt(req.body.count)||20); return {}; }
    if (req.params.action === 'votes') { simulateVotes(); return {}; }
    if (req.params.action === 'points') { simulatePoints(); return {}; }
    if (req.params.action === 'round') { snapshotResults(); state.round = { ...(state.round||{}), resultReady:true }; return {}; }
    if (req.params.action === 'clear') {
      state.players = state.players.filter(p => !p.simulated);
      state.vote = null;
      state.gameState = {};
      state.activeGame = null;
      state.phase = 'STANDBY';
      state.round = { ...(state.round||{}), resultReady:false, winner:null };
      return {};
    }
    throw makeFlowError('Accion de test no valida.');
  });
});

app.post('/api/admin/caso/test/:action', requireAdmin, (req, res) => {
  runAdminCommand(req, res, `Caso test: ${req.params.action}`, () => {
    const caso = simulateCaso(req.params.action);
    return { caso };
  });
});

app.post('/api/admin/recover/:action', requireAdmin, (req, res) => {
  runAdminCommand(req, res, `Recover game: ${req.params.action}`, () => {
    const result = recoverGame(req.params.action);
    return { recovery:result };
  });
});

app.post('/api/admin/stress/:count', requireAdmin, (req, res) => {
  runAdminCommand(req, res, `Stress test: ${req.params.count}`, () => {
    const result = stressTest(req.params.count);
    return { stress:result };
  });
});

app.post('/api/admin/phase', requireAdmin, (req, res) => {
  runAdminCommand(req, res, `Fase -> ${normalizePhase(req.body.phase)}`, () => {
    setPhase(req.body.phase, { force: !!req.body.force });
    return {};
  });
});

app.post('/api/admin/game/set', requireAdmin, (req, res) => {
  runAdminCommand(req, res, `Juego seleccionado: ${req.body.game || 'ninguno'}`, () => {
    const game = req.body.game ? gameByIdOrName(req.body.game) : null;
    state.activeGame = game ? game.name : (req.body.game || null);
    return {};
  });
});

app.post('/api/admin/vote/open', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Votacion abierta', () => {
    const games = nextVoteGames();
    if (!games.length) throw makeFlowError('No hay juegos disponibles');
    const finalOnly = games.length === 1 && games[0].final;
    const options = games.map(voteOptionForGame);
    setPhase('VOTING', { force: ['HUB','JOIN_SESSION','RESULTS','RANKING','STANDBY'].includes(normalizePhase(state.phase)) });
    state.vote = { title: req.body.title || (finalOnly ? 'EL CIERRE DE LA NOCHE' : 'A QUE JUGAMOS?'), options, open:true, total:0 };
    state.round = { id:(state.round?.id||0)+1, pointsApplied:false, resultReady:false, winner:null };
    return { options };
  });
});

app.post('/api/admin/vote/close', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Votacion cerrada', () => {
    if (!state.vote) throw makeFlowError('Sin votacion');
    state.vote.open = false;
    const winner = state.vote.options.reduce((a,b) => b.count>a.count ? b : a);
    state.activeGame = winner.label;
    state.round = { ...(state.round||{}), winner, pointsApplied:false, resultReady:false };
    setPhase('HUB');
    return { winner };
  });
});

app.post('/api/admin/points', requireAdmin, (req, res) => {
  const { playerId, delta, set: setVal } = req.body;
  const player = state.players.find(p => p.id === playerId);
  if (!player) return res.status(404).json({ error:'No encontrado' });
  if (setVal !== undefined) player.points = Math.max(0, setVal);
  else player.points = Math.max(0, (player.points||0) + (delta||0));
  pushState();
  res.json({ ok:true, player });
});

app.post('/api/admin/points/team', requireAdmin, (req, res) => {
  const { team, delta } = req.body;
  state.players.filter(p=>p.team===team).forEach(p => { p.points = Math.max(0,(p.points||0)+(delta||0)); });
  pushState();
  res.json({ ok:true });
});

app.post('/api/admin/kick', requireAdmin, (req, res) => {
  state.players = state.players.filter(p => p.id !== req.body.playerId);
  pushState();
  res.json({ ok:true });
});

app.post('/api/admin/music', requireAdmin, (req, res) => {
  const { title, artist, image, addedBy } = req.body;
  state.music.current = title ? { title, artist:artist||'', image:image||'', addedBy:addedBy||'' } : null;
  pushState();
  res.json({ ok:true });
});

app.post('/api/admin/audio', requireAdmin, (req, res) => {
  const current = state.audio || { masterVolume:.85, musicVolume:.36, sfxVolume:.78, muted:false };
  state.audio = {
    masterVolume: req.body.masterVolume == null ? current.masterVolume : clamp01(req.body.masterVolume),
    musicVolume: req.body.musicVolume == null ? current.musicVolume : clamp01(req.body.musicVolume),
    sfxVolume: req.body.sfxVolume == null ? current.sfxVolume : clamp01(req.body.sfxVolume),
    muted: req.body.muted == null ? !!current.muted : !!req.body.muted,
  };
  pushState();
  res.json({ ok:true, audio:state.audio, state:getPublicState() });
});

app.post('/api/admin/announce', requireAdmin, (req, res) => {
  const { text, color } = req.body;
  state.announcement = text ? { text, color:color||'#ff4f93', ts:Date.now() } : null;
  pushState();
  if (text) {
    const ts = state.announcement.ts;
    setTimeout(() => { if (state.announcement?.ts === ts) { state.announcement=null; pushState(); } }, 8000);
  }
  res.json({ ok:true });
});

app.post('/api/admin/guests', requireAdmin, (req, res) => {
  state.totalGuests = Math.max(1, parseInt(req.body.total)||20);
  pushState();
  res.json({ ok:true });
});

app.post('/api/admin/game/start', requireAdmin, (req, res) => {
  runAdminCommand(req, res, `Juego iniciado: ${req.body.gameId || state.activeGame}`, () => {
    const game = gameByIdOrName(req.body.gameId || state.activeGame);
    if (!game) throw makeFlowError('Juego invalido');
    if (normalizePhase(state.phase) !== 'GAME_INTRO' && !req.body.force) throw makeFlowError('No se puede empezar sin pasar por GAME_INTRO.');
    state.activeGame = game.name;
    startSelectedGame();
    setPhase('GAME_ACTIVE', { force: !!req.body.force });
    return { game:state.activeGame };
  });
});

app.post('/api/admin/impostor/voting', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Impostor: abrir votacion', () => {
    const gs = impostorEnsureGame();
    if (gs.status !== 'IMPOSTOR_DISCUSSION') {
      while (gs.status !== 'IMPOSTOR_DISCUSSION' && gs.status !== 'IMPOSTOR_GAME_END') impostorNext({ force:true });
    }
    if (gs.status === 'IMPOSTOR_DISCUSSION') impostorNext({ force:true });
    return { impostor:impostorAdminState(gs) };
  });
});

app.post('/api/admin/impostor/start', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Impostor: nueva partida', () => {
    startImpostor();
    setPhase('GAME_ACTIVE', { force:true });
    return { impostor:impostorAdminState(state.gameState) };
  });
});

app.post('/api/admin/impostor/next', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Impostor: siguiente accion segura', () => ({ impostor:impostorNext({ force:!!req.body.force }) }));
});

app.post('/api/admin/impostor/generate-pair', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Impostor: generar otro par', () => {
    const gs = impostorEnsureGame();
    if (!['IMPOSTOR_LOBBY','IMPOSTOR_GENERATING'].includes(gs.status)) throw makeFlowError('Solo puedes generar otro par antes de repartir roles.');
    impostorGeneratePair(gs);
    return { impostor:impostorAdminState(gs) };
  });
});

app.post('/api/admin/impostor/pause', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Impostor: pausa', () => { impostorPause(); return { impostor:impostorAdminState(state.gameState) }; });
});

app.post('/api/admin/impostor/resume', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Impostor: continuar', () => { impostorResume(); return { impostor:impostorAdminState(state.gameState) }; });
});

app.post('/api/admin/impostor/repeat', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Impostor: repetir fase', () => { impostorRepeatPhase(); return { impostor:impostorAdminState(state.gameState) }; });
});

app.post('/api/admin/impostor/cancel', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Impostor: cancelar', () => { impostorCancel(); return { impostor:impostorAdminState(state.gameState) }; });
});

app.post('/api/admin/impostor/safe-reset', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Impostor: safe reset', () => {
    state.gameState = {};
    state.activeGame = null;
    state.phase = 'STANDBY';
    return {};
  });
});

app.post('/api/admin/impostor/test/:action', requireAdmin, (req, res) => {
  runAdminCommand(req, res, `Impostor test: ${req.params.action}`, () => {
    const action = req.params.action;
    if (action === 'players12') {
      simulatePlayers(12);
      return { players:state.players.length };
    }
    if (action === 'start') {
      if (connectedPlayers().length < 12) simulatePlayers(12);
      startImpostor();
      setPhase('GAME_ACTIVE', { force:true });
      return { impostor:impostorAdminState(state.gameState) };
    }
    const gs = impostorEnsureGame();
    if (action === 'turn') {
      while (!['IMPOSTOR_TURN_ACTIVE','IMPOSTOR_GAME_END'].includes(gs.status)) impostorNext({ force:true });
      return { impostor:impostorAdminState(gs) };
    }
    if (action === 'votes') {
      while (!['IMPOSTOR_VOTING','IMPOSTOR_GAME_END'].includes(gs.status)) impostorNext({ force:true });
      const candidates = impostorAliveIds(gs).filter(id => id !== gs.impostors[0]);
      impostorAliveIds(gs, true).forEach((id, idx) => { gs.votes[id] = candidates[idx % candidates.length] || gs.impostors[0]; });
      impostorNext({ force:true });
      return { impostor:impostorAdminState(gs) };
    }
    if (action === 'tie') {
      while (!['IMPOSTOR_VOTING','IMPOSTOR_GAME_END'].includes(gs.status)) impostorNext({ force:true });
      const ids = impostorAliveIds(gs);
      const a = ids[0], b = ids[1];
      impostorAliveIds(gs, true).forEach((id, idx) => { gs.votes[id] = idx % 2 === 0 ? a : b; });
      impostorNext({ force:true });
      return { impostor:impostorAdminState(gs) };
    }
    if (action === 'normals_win') {
      if (!gs.rolesLocked) {
        impostorSelectRoles(gs);
        impostorBuildTurnOrder(gs);
      }
      gs.eliminated = [...new Set([...(gs.eliminated || []), ...(gs.impostors || [])])];
      gs.winner = 'normals';
      impostorFinishGame(gs);
      return { impostor:impostorAdminState(gs) };
    }
    if (action === 'impostors_win') {
      if (!gs.rolesLocked) {
        impostorSelectRoles(gs);
        impostorBuildTurnOrder(gs);
      }
      gs.eliminated = impostorAliveIds(gs).filter(id => !(gs.impostors || []).includes(id)).slice(0, Math.max(0, impostorAliveIds(gs).length - (gs.impostors || []).length * 2));
      gs.winner = 'impostors';
      impostorFinishGame(gs);
      return { impostor:impostorAdminState(gs) };
    }
    throw makeFlowError('Accion de test impostor no valida.');
  });
});

// ── CASO admin actions ──────────────────────────────────────
// Mentiroso admin actions
app.post('/api/admin/mentiroso/start', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Mentiroso: nueva partida', () => {
    startMentiroso();
    setPhase('GAME_ACTIVE', { force:true });
    return { mentiroso:mentirosoPublicState(state.gameState) };
  });
});

app.post('/api/admin/mentiroso/next', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Mentiroso: siguiente accion segura', () => ({ mentiroso:mentirosoRunSafeAction() }));
});

app.post('/api/admin/mentiroso/pause', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Mentiroso: pausa', () => ({ mentiroso:mentirosoPause() }));
});

app.post('/api/admin/mentiroso/resume', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Mentiroso: reanudar', () => ({ mentiroso:mentirosoResume() }));
});

app.post('/api/admin/mentiroso/safe-reset', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Mentiroso: safe reset', () => ({ mentiroso:mentirosoSafeReset() }));
});

app.post('/api/admin/mentiroso/cancel', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Mentiroso: partida cancelada', () => {
    if (state.gameState?.type === 'mentiroso') state.gameState = {};
    state.activeGame = null;
    setPhase('HUB', { force:true });
    return {};
  });
});

app.post('/api/player/mentiroso/play', (req, res) => {
  try {
    const player = state.players.find(p => p.id === req.body.playerId);
    if (!player) return res.status(404).json({ error:'Jugador no encontrado' });
    const mentiroso = mentirosoRegisterPlay(player.id, req.body);
    pushState();
    res.json({ ok:true, mentiroso, playerState:playerPrivateState(player.id) });
  } catch (e) {
    res.status(e.status || 400).json({ error:e.message, state:getPublicState() });
  }
});

app.post('/api/player/mentiroso/challenge', (req, res) => {
  try {
    const player = state.players.find(p => p.id === req.body.playerId);
    if (!player) return res.status(404).json({ error:'Jugador no encontrado' });
    const mentiroso = mentirosoChallenge(player.id);
    pushState();
    res.json({ ok:true, mentiroso, playerState:playerPrivateState(player.id) });
  } catch (e) {
    res.status(e.status || 400).json({ error:e.message, state:getPublicState() });
  }
});

app.post('/api/admin/caso/next', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Caso Cerrado: siguiente fase', () => {
    const caso = casoNext();
    state.players.filter(p=>p.connected).forEach(p => sendToPlayer(p.id, { type:'player_state', data:playerPrivateState(p.id) }));
    return { caso };
  });
});

app.post('/api/admin/caso/reveal', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Caso Cerrado: revelar verdad', () => {
    const gs = casoEnsure();
    gs.veredicto = gs.veredicto || casoVerdict(gs);
    gs.truthRevealed = true;
    casoSetPhase(gs, 'CASO_REVEAL');
    state.players.filter(p=>p.connected).forEach(p => sendToPlayer(p.id, { type:'player_state', data:playerPrivateState(p.id) }));
    return { caso:casoPublicState(gs) };
  });
});

app.post('/api/admin/caso/close-voting', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Caso Cerrado: cerrar votacion', () => {
    const gs = casoEnsure();
    if (gs.phase !== 'CASO_VOTING') throw makeFlowError('La votacion no esta abierta.');
    gs.veredicto = casoVerdict(gs);
    casoSetPhase(gs, 'CASO_REVEAL');
    state.players.filter(p=>p.connected).forEach(p => sendToPlayer(p.id, { type:'player_state', data:playerPrivateState(p.id) }));
    return { caso:casoPublicState(gs) };
  });
});

app.post('/api/admin/caso/force-voting', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Caso Cerrado: forzar votacion', () => {
    const gs = casoEnsure();
    casoSetPhase(gs, 'CASO_VOTING');
    state.players.filter(p=>p.connected).forEach(p => sendToPlayer(p.id, { type:'player_state', data:playerPrivateState(p.id) }));
    return { caso:casoPublicState(gs) };
  });
});

app.post('/api/admin/caso/pause', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Caso Cerrado: pausa', () => ({ caso:casoPause() }));
});

app.post('/api/admin/caso/resume', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Caso Cerrado: reanudar', () => ({ caso:casoResume() }));
});

app.post('/api/admin/caso/repeat', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Caso Cerrado: repetir fase', () => ({ caso:casoRepeatPhase() }));
});

app.post('/api/admin/caso/safe-reset', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Caso Cerrado: nuevo expediente', () => {
    startCaso();
    return { caso:casoPublicState(state.gameState) };
  });
});

app.post('/api/admin/caso/phase', requireAdmin, (req, res, next) => {
  const phase = casoNormalizePhase(req.body.phase);
  if (state.gameState?.type === 'caso' && CASO_PHASES.includes(phase)) {
    return runAdminCommand(req, res, 'Caso Cerrado: fase', () => {
      const gs = casoEnsure();
      casoSetPhase(gs, phase);
      state.players.filter(p=>p.connected).forEach(p => sendToPlayer(p.id, { type:'player_state', data:playerPrivateState(p.id) }));
      return { caso:casoPublicState(gs) };
    });
  }
  return next();
});

// ── CONTRABANDO admin actions ───────────────────────────────
app.post('/api/admin/contrabando/next', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Contrabando: siguiente accion segura', () => ({ contrabando:contrabandoRunSafeAction() }));
});

app.post('/api/admin/contrabando/win', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Contrabando: ganador manual', () => {
    const gs = contrabandoEnsure();
    if (gs.status !== CONTRABANDO_STATUS.RESULTS) throw makeFlowError('Primero muestra resultados.');
    const { team } = req.body;
    gs.winner = (gs.teams || []).find(t => t.id === team) || { id:team, name:team };
    contrabandoSetStatus(gs, CONTRABANDO_STATUS.WINNER);
    contrabandoLog(gs, `Ganador manual: ${gs.winner.name || gs.winner.id}.`, 'win', 'victory');
    return { contrabando:safeGameState() };
  });
});

app.post('/api/admin/contrabando/validate', requireAdmin, (req, res) => {
  runAdminCommand(req, res, `Contrabando: validar ${req.body.team}`, () => {
    const sub = contrabandoValidateSubmission(req.body.team, !!req.body.accepted);
    return { submission:sub, contrabando:safeGameState() };
  });
});

app.post('/api/admin/contrabando/team', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Contrabando: editar equipo', () => {
    const gs = contrabandoEnsure();
    if (![CONTRABANDO_STATUS.SETUP, CONTRABANDO_STATUS.TEAM_REVEAL, CONTRABANDO_STATUS.CAPTAINS, CONTRABANDO_STATUS.BRIEFING].includes(gs.status)) {
      throw makeFlowError('Solo puedes editar equipos antes de empezar la partida.');
    }
    const player = state.players.find(p => p.id === req.body.playerId);
    const team = (gs.teams || []).find(t => t.id === req.body.team);
    if (!player) throw makeFlowError('Jugador no encontrado.');
    if (!team) throw makeFlowError('Equipo no válido.');
    const prevTeam = player.team;
    const prevTeamGameId = player.teamGameId;
    const prevCaptains = { ...(gs.captains || {}) };
    const prevCaptainVotes = JSON.parse(JSON.stringify(gs.captainVotes || {}));
    player.team = team.id;
    player.teamGameId = 'contrabando';
    (gs.teams || []).forEach(t => {
      t.playerIds = state.players.filter(p => p.team === t.id && p.teamGameId === 'contrabando').map(p => p.id);
      if (gs.captains?.[t.id] && !t.playerIds.includes(gs.captains[t.id])) {
        delete gs.captains[t.id];
        t.captainId = null;
      }
      gs.captainVotes = gs.captainVotes || {};
      gs.captainVotes[t.id] = gs.captainVotes[t.id] || {};
      const ids = new Set(t.playerIds);
      Object.keys(gs.captainVotes[t.id]).forEach(voterId => {
        const candidateId = gs.captainVotes[t.id][voterId];
        if (!ids.has(voterId) || !ids.has(candidateId)) delete gs.captainVotes[t.id][voterId];
      });
    });
    try {
      contrabandoAssertTeams(gs);
    } catch (err) {
      player.team = prevTeam;
      player.teamGameId = prevTeamGameId;
      gs.captains = prevCaptains;
      gs.captainVotes = prevCaptainVotes;
      (gs.teams || []).forEach(t => { t.playerIds = state.players.filter(p => p.team === t.id && p.teamGameId === 'contrabando').map(p => p.id); });
      (gs.teams || []).forEach(t => { t.captainId = gs.captains?.[t.id] || null; });
      throw err;
    }
    contrabandoLog(gs, `${player.name} movido a ${team.name}.`, 'team', null);
    return { contrabando:safeGameState() };
  });
});

app.post('/api/admin/contrabando/captain', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Contrabando: elegir lider', () => {
    const gs = contrabandoEnsure();
    if (![CONTRABANDO_STATUS.SETUP, CONTRABANDO_STATUS.TEAM_REVEAL, CONTRABANDO_STATUS.CAPTAINS, CONTRABANDO_STATUS.BRIEFING].includes(gs.status)) {
      throw makeFlowError('Solo puedes elegir lideres antes de empezar la partida.');
    }
    const captain = contrabandoSetCaptain(gs, req.body.team, req.body.playerId);
    return { captain, contrabando:safeGameState() };
  });
});

app.post('/api/admin/contrabando/auto-captains', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Contrabando: capitanes automaticos', () => {
    const gs = contrabandoEnsure();
    const captains = contrabandoAutoAssignCaptains(gs);
    return { captains, contrabando:safeGameState() };
  });
});

app.post('/api/player/contrabando/captain', (req, res) => {
  try {
    const gs = contrabandoEnsure();
    const result = contrabandoVoteCaptain(gs, req.body.playerId, req.body.candidateId);
    const playerState = playerPrivateState(req.body.playerId);
    pushState();
    return res.json({ ok:true, result, playerState, contrabando:safeGameState() });
  } catch (e) {
    return res.status(e.status || 400).json({ error:e.message });
  }
});

app.post('/api/admin/contrabando/extra-points', requireAdmin, (req, res) => {
  runAdminCommand(req, res, `Contrabando: puntos extra ${req.body.team}`, () => {
    const gs = contrabandoEnsure();
    if (![CONTRABANDO_STATUS.ACTIVE, CONTRABANDO_STATUS.EVENT, CONTRABANDO_STATUS.VALIDATION, CONTRABANDO_STATUS.FINAL_RUSH].includes(gs.status)) throw makeFlowError('No puedes dar puntos extra fuera de partida.');
    const team = (gs.teams || []).find(t => t.id === req.body.team);
    const points = Math.max(-500, Math.min(500, Number(req.body.points) || 0));
    if (!team) throw makeFlowError('Equipo no válido.');
    if (!points) throw makeFlowError('Puntos extra inválidos.');
    const sub = {
      id:`cbextra_${Date.now()}_${Math.random().toString(36).slice(2,7)}`,
      team:team.id,
      teamName:team.name,
      item:{ objeto:req.body.reason || 'Puntos extra admin' },
      valid:true,
      at:Date.now(),
      points,
      rank:null,
      recipients:[],
      breakdown:{ admin:true, reason:req.body.reason || 'extra' },
      missionId:null,
      applied:true,
    };
    gs.submissions = [...(gs.submissions || []), sub];
    gs.deliveries = [...(gs.deliveries || []), sub];
    sub.recipients = contrabandoSyncPoints(gs).filter(p => p.team === team.id);
    contrabandoLog(gs, `${team.name}: puntos extra admin ${points > 0 ? '+' : ''}${points}.`, 'score', 'token');
    contrabandoLeaderCheck(gs);
    return { submission:sub, contrabando:safeGameState() };
  });
});

app.post('/api/admin/contrabando/mission/cancel', requireAdmin, (req, res) => {
  runAdminCommand(req, res, `Contrabando: cancelar misión ${req.body.team}`, () => {
    const gs = contrabandoEnsure();
    const team = (gs.teams || []).find(t => t.id === req.body.team);
    if (!team) throw makeFlowError('Equipo no válido.');
    const missionId = gs.currentMission?.byTeam?.[team.id];
    const mission = (gs.missions || []).find(m => m.id === missionId);
    if (!mission || mission.completedBy?.includes(team.id)) throw makeFlowError('No hay misión cancelable.');
    mission.cancelled = true;
    mission.cancelledAt = Date.now();
    delete gs.missionDeadline?.[team.id];
    contrabandoLog(gs, `${team.name}: misión cancelada por admin.`, 'mission', 'fail');
    return { mission, contrabando:safeGameState() };
  });
});

app.post('/api/admin/contrabando/mission/skip', requireAdmin, (req, res) => {
  runAdminCommand(req, res, `Contrabando: saltar misión ${req.body.team}`, () => {
    const gs = contrabandoEnsure();
    const team = (gs.teams || []).find(t => t.id === req.body.team);
    const progress = gs.teamProgress?.[req.body.team];
    if (!team || !progress) throw makeFlowError('Equipo no válido.');
    const missionId = gs.currentMission?.byTeam?.[team.id];
    const mission = (gs.missions || []).find(m => m.id === missionId);
    if (mission) {
      mission.skipped = true;
      mission.skippedAt = Date.now();
    }
    progress.index += 1;
    progress.routeRejects = 0;
    progress.routeStartedAt = Date.now();
    contrabandoEnsureObjective(gs, progress.index);
    contrabandoAssignMissions(gs);
    contrabandoRefreshItems(gs);
    contrabandoLog(gs, `${team.name}: misión saltada por admin.`, 'mission', null);
    return { mission, contrabando:safeGameState() };
  });
});

app.post('/api/admin/contrabando/event', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Contrabando: evento especial', () => {
    const event = contrabandoTriggerEvent(req.body.event);
    return { event, contrabando:safeGameState() };
  });
});

app.post('/api/admin/contrabando/tokens', requireAdmin, (req, res) => {
  runAdminCommand(req, res, `Contrabando: fichas para ${req.body.team}`, () => {
    const gs = contrabandoEnsure();
    const team = req.body.team;
    const delta = Number(req.body.delta) || 0;
    if (!gs.tokens || !(team in gs.tokens)) throw makeFlowError('Equipo no válido.');
    gs.tokens[team] = Math.max(0, (gs.tokens[team] || 0) + delta);
    contrabandoLog(gs, `Admin: ${team} ${delta>=0?'+':''}${delta} fichas (total ${gs.tokens[team]}).`, 'token', 'token');
    return { tokens:gs.tokens, contrabando:safeGameState() };
  });
});

app.post('/api/admin/contrabando/market', requireAdmin, (req, res) => {
  runAdminCommand(req, res, `Contrabando: ${req.body.team} usa ${req.body.action}`, () => {
    const resolved = contrabandoSpendToken(req.body.team, req.body.action, req.body);
    return { resolved, contrabando:safeGameState() };
  });
});

// Jugador gasta ficha (vía WS o HTTP simple)
app.post('/api/player/contrabando/market', (req, res) => {
  try {
    const player = state.players.find(p => p.id === req.body.playerId);
    if (!player) return res.status(404).json({ error:'Jugador no encontrado' });
    const gs = contrabandoEnsure();
    const captainId = contrabandoTeamCaptainId(gs, player.team);
    if (!captainId || captainId !== player.id) {
      return res.status(403).json({ error:'Solo el lider de tu banda puede gastar fichas y powerups.' });
    }
    const resolved = contrabandoSpendToken(player.team, req.body.action, req.body);
    pushState();
    return res.json({ ok:true, resolved });
  } catch (e) {
    return res.status(e.status || 400).json({ error:e.message });
  }
});

// ── PLANO SECUENCIA admin actions ───────────────────────────

app.all('/api/admin/plano/:action', requireAdmin, (req, res) => {
  purgeCancelledPlanoState();
  pushState();
  res.status(410).json({ error:'Plano Secuencia esta cancelado', state:getPublicState() });
});

app.all('/api/player/plano/:action', (req, res) => {
  res.status(410).json({ error:'Plano Secuencia esta cancelado' });
});

app.post('/api/admin/plano/start', requireAdmin, (req, res) => {
  try {
    if (state.gameState.type !== 'plano') return res.status(400).json({ error:'No hay plano activo' });
    planoNextPhase();
    pushState();
    res.json({ ok:true });
  } catch (e) {
    res.status(e.status || 400).json({ error:e.message });
  }
});

app.post('/api/admin/plano/next', requireAdmin, (req, res) => {
  try {
    if (state.gameState.type !== 'plano') return res.status(400).json({ error:'No hay plano activo' });
    planoNextPhase();
    pushState();
    res.json({ ok:true, state:getPublicState() });
  } catch (e) {
    res.status(e.status || 400).json({ error:e.message, state:getPublicState() });
  }
});

app.post('/api/admin/plano/capture', requireAdmin, (req, res) => {
  if (state.gameState.type !== 'plano') return res.status(400).json({ error:'No hay plano activo' });
  const photo = planoCapturePhoto('CAPTURA ADMIN');
  if (!photo) return res.status(400).json({ error:'No hay señal de cámara para capturar' });
  pushState();
  res.json({ ok:true, photo, state:getPublicState() });
});

app.post('/api/admin/plano/camera-override', requireAdmin, (req, res) => {
  state.planoMedia = state.planoMedia || { frame:null, photos:[], camera:{} };
  state.planoMedia.camera = state.planoMedia.camera || {};
  state.planoMedia.camera.manualOverride = !!req.body.enabled;
  pushState();
  res.json({ ok:true, state:getPublicState() });
});

app.post('/api/admin/plano/score', requireAdmin, (req, res) => {
  try {
    if (state.gameState.type !== 'plano') return res.status(400).json({ error:'No hay plano activo' });
    const { team } = req.body;
    const judges = Array.isArray(req.body.judges)
      ? req.body.judges.map(n => Math.max(0, Math.min(10, Number(n) || 0))).slice(0, 3)
      : null;
    const pts = judges ? judges.reduce((a, b) => a + b, 0) : (Number(req.body.pts) || 0);
    planoApplyScore(team, judges || [pts || 0], pts);
    pushState();
    res.json({ ok:true, state:getPublicState() });
  } catch (e) {
    res.status(e.status || 400).json({ error:e.message, state:getPublicState() });
  }
});

app.post('/api/player/plano/judge-vote', (req, res) => {
  try {
    const gs = state.gameState;
    if (gs.type !== 'plano' || gs.phase !== PLANO_STATUS.JUDGING) throw makeFlowError('La votacion de jueces no esta abierta.');
    const playerId = req.body.playerId;
    const score = Math.max(1, Math.min(10, Number(req.body.score) || 0));
    if (!playerId || !(gs.judgeIds || []).includes(playerId)) throw makeFlowError('Solo los jueces pueden votar.', 403);
    if (!score) throw makeFlowError('Puntuacion invalida.');
    gs.judgeVotes = gs.judgeVotes || {};
    gs.judgeVotes[gs.currentTeam] = gs.judgeVotes[gs.currentTeam] || {};
    if (gs.judgeVotes[gs.currentTeam][playerId]) throw makeFlowError('Ya has votado esta ronda.');
    gs.judgeVotes[gs.currentTeam][playerId] = score;
    const votes = Object.values(gs.judgeVotes[gs.currentTeam]);
    if (votes.length >= Math.min(3, (gs.judgeIds || []).length)) {
      const total = votes.reduce((a, b) => a + b, 0);
      planoApplyScore(gs.currentTeam, votes, total);
    }
    pushState();
    res.json({ ok:true, playerState:playerPrivateState(playerId), state:getPublicState() });
  } catch (e) {
    res.status(e.status || 400).json({ error:e.message });
  }
});

// ── ÚLTIMO EXAMEN admin actions ─────────────────────────────
function examenRunAdmin(req, res, label, fn) {
  try {
    const gs = examenEnsure();
    const result = fn(gs) || {};
    examenBroadcastPrivate();
    addAdminLog(`Examen: ${label}`, 'info');
    pushState();
    res.json({ ok:true, state:getAdminState(), examen:examenAdminState(), ...result });
  } catch (err) {
    res.status(err.code === 'FLOW' ? 400 : 500).json({ error: err.message });
  }
}

app.post('/api/admin/examen/start', requireAdmin, (req, res) => {
  try {
    state.gameState.pointsSnapshot = {};
    state.players.forEach(p => { state.gameState.pointsSnapshot[p.id] = p.points||0; });
    state.activeGame = 'ÚLTIMO EXAMEN';
    markGamePlayed(gameByIdOrName('examen'));
    startExamen();
    state.phase = 'GAME_ACTIVE';
    pushState();
    res.json({ ok:true, state:getAdminState(), examen:examenAdminState() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/examen/team-reveal', requireAdmin, (req, res) => examenRunAdmin(req, res, 'team-reveal', gs => { examenSetStatus(gs, 'EXAMEN_TEAM_REVEAL'); }));
app.post('/api/admin/examen/intro', requireAdmin, (req, res) => examenRunAdmin(req, res, 'intro', gs => { examenSetStatus(gs, 'EXAMEN_INTRO'); }));
app.post('/api/admin/examen/launch', requireAdmin, (req, res) => examenRunAdmin(req, res, 'launch', gs => {
  if (gs.status !== 'EXAMEN_ACTIVE' && gs.status !== 'EXAMEN_INTRO') examenSetStatus(gs, 'EXAMEN_ACTIVE');
  else examenSetStatus(gs, 'EXAMEN_ACTIVE');
  if (gs.currentQuestion) throw makeFlowError('Ya hay una pregunta lanzada. Valida primero.');
  const q = examenLaunchNextQuestion(gs);
  return { question: examenPublicQuestion(q) };
}));
app.post('/api/admin/examen/pick-answerer', requireAdmin, (req, res) => examenRunAdmin(req, res, 'pick-answerer', gs => {
  const { playerId } = req.body || {};
  examenPickAnswerer(gs, playerId);
}));
app.post('/api/admin/examen/correct', requireAdmin, (req, res) => examenRunAdmin(req, res, 'correct', gs => {
  if (gs.status !== 'EXAMEN_ACTIVE') throw makeFlowError('No estás en fase activa.');
  examenMarkCorrect(gs);
}));
app.post('/api/admin/examen/wrong', requireAdmin, (req, res) => examenRunAdmin(req, res, 'wrong', gs => {
  if (gs.status !== 'EXAMEN_ACTIVE') throw makeFlowError('No estás en fase activa.');
  examenMarkWrong(gs);
}));
app.post('/api/admin/examen/pass', requireAdmin, (req, res) => examenRunAdmin(req, res, 'pass', gs => {
  if (gs.status !== 'EXAMEN_ACTIVE') throw makeFlowError('No estás en fase activa.');
  examenPass(gs);
}));
app.post('/api/admin/examen/skip', requireAdmin, (req, res) => examenRunAdmin(req, res, 'skip', gs => examenSkip(gs)));
app.post('/api/admin/examen/end', requireAdmin, (req, res) => examenRunAdmin(req, res, 'end', gs => { examenFinish(gs); examenSetStatus(gs, 'EXAMEN_END'); }));
app.post('/api/admin/examen/next', requireAdmin, (req, res) => examenRunAdmin(req, res, 'next', gs => {
  switch (gs.status) {
    case 'EXAMEN_SETUP': examenSetStatus(gs, 'EXAMEN_TEAM_REVEAL'); break;
    case 'EXAMEN_TEAM_REVEAL': examenSetStatus(gs, 'EXAMEN_INTRO'); break;
    case 'EXAMEN_INTRO':
      examenSetStatus(gs, 'EXAMEN_ACTIVE');
      examenLaunchNextQuestion(gs);
      break;
    case 'EXAMEN_ACTIVE':
      if (gs.currentQuestion) throw makeFlowError('Hay una pregunta sin resolver. Usa Correcto/Incorrecto/Pasar.');
      examenLaunchNextQuestion(gs);
      break;
    case 'EXAMEN_RESULTS': examenSetStatus(gs, 'EXAMEN_END'); break;
    case 'EXAMEN_END': break;
  }
}));
app.post('/api/admin/examen/swap-teams', requireAdmin, (req, res) => examenRunAdmin(req, res, 'swap-teams', gs => {
  // intercambia los teams del rosco (raro pero útil para corregir)
  const [a, b] = gs.teamOrder;
  state.players.filter(p => p.teamGameId === 'examen').forEach(p => { p.team = p.team === a ? b : a; });
}));
app.post('/api/admin/examen/award', requireAdmin, (req, res) => examenRunAdmin(req, res, 'award', gs => {
  const { playerId, delta } = req.body || {};
  const p = state.players.find(pl => pl.id === playerId);
  if (!p) throw makeFlowError('Jugador no encontrado.');
  const d = parseInt(delta, 10) || 0;
  p.points = (p.points||0) + d;
  if (p.team) gs.teamScores[p.team] = (gs.teamScores[p.team]||0) + d;
  examenLog(gs, `Admin: corrección ${d>=0?'+':''}${d} a ${p.name}`);
}));
app.post('/api/admin/examen/safe-reset', requireAdmin, (req, res) => {
  try {
    state.gameState = {};
    state.activeGame = null;
    if (normalizePhase(state.phase) === 'GAME_ACTIVE') state.phase = 'HUB';
    addAdminLog('Examen: safe reset', 'info');
    pushState();
    res.json({ ok:true, state:getAdminState() });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Test actions
app.post('/api/admin/examen/test/:action', requireAdmin, (req, res) => {
  try {
    const action = req.params.action;
    if (action === 'players') { simulatePlayers(8); pushState(); return res.json({ ok:true, state:getAdminState() }); }
    if (action === 'start') {
      if (state.players.filter(p=>p.connected).length < 4) simulatePlayers(8);
      state.gameState = {};
      state.gameState.pointsSnapshot = {};
      state.players.forEach(p => { state.gameState.pointsSnapshot[p.id] = p.points||0; });
      state.activeGame = 'ÚLTIMO EXAMEN';
      startExamen();
      state.phase = 'GAME_ACTIVE';
      pushState();
      return res.json({ ok:true, state:getAdminState(), examen:examenAdminState() });
    }
    if (action === 'auto-question') {
      const gs = examenEnsure();
      if (gs.status === 'EXAMEN_SETUP') examenSetStatus(gs, 'EXAMEN_TEAM_REVEAL');
      if (gs.status === 'EXAMEN_TEAM_REVEAL') examenSetStatus(gs, 'EXAMEN_INTRO');
      if (gs.status === 'EXAMEN_INTRO') { examenSetStatus(gs, 'EXAMEN_ACTIVE'); examenLaunchNextQuestion(gs); }
      else if (!gs.currentQuestion) examenLaunchNextQuestion(gs);
      examenBroadcastPrivate(); pushState();
      return res.json({ ok:true, state:getAdminState(), examen:examenAdminState() });
    }
    if (action === 'auto-correct') { const gs = examenEnsure(); if (gs.currentQuestion) examenMarkCorrect(gs); examenBroadcastPrivate(); pushState(); return res.json({ ok:true, examen:examenAdminState() }); }
    if (action === 'auto-wrong') { const gs = examenEnsure(); if (gs.currentQuestion) examenMarkWrong(gs); examenBroadcastPrivate(); pushState(); return res.json({ ok:true, examen:examenAdminState() }); }
    if (action === 'auto-pass') { const gs = examenEnsure(); if (gs.currentQuestion) examenPass(gs); examenBroadcastPrivate(); pushState(); return res.json({ ok:true, examen:examenAdminState() }); }
    if (action === 'finish') { const gs = examenEnsure(); examenFinish(gs); examenSetStatus(gs, 'EXAMEN_END'); examenBroadcastPrivate(); pushState(); return res.json({ ok:true, examen:examenAdminState() }); }
    if (action === 'safe-reset') {
      state.gameState = {}; state.activeGame = null; if (normalizePhase(state.phase) === 'GAME_ACTIVE') state.phase = 'HUB'; pushState();
      return res.json({ ok:true, state:getAdminState() });
    }
    return res.status(400).json({ error:'Acción desconocida' });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

app.post('/api/admin/results/snapshot', requireAdmin, (req, res) => {
  runAdminCommand(req, res, 'Resultados capturados', () => {
    const deltas = snapshotResults();
    if (normalizePhase(state.phase) === 'GAME_ACTIVE') setPhase('RESULTS');
    else if (normalizePhase(state.phase) !== 'RESULTS') setPhase('RESULTS', { force:true });
    return { deltas };
  });
});

app.post('/api/admin/reset', requireAdmin, (req, res) => {
  runAdminCommand(req, res, req.body?.hard ? 'Hard reset' : 'Safe reset', () => {
    if (req.body?.hard) {
      if (req.body.confirm !== 'BORRAR TODO') throw makeFlowError('Hard reset requiere confirmacion: BORRAR TODO');
      hardReset();
    } else {
      safeReset();
    }
    return {};
  });
});

// ═══════════════════════════════════════════════════════════
// LÓGICA DE JUEGOS
// ═══════════════════════════════════════════════════════════
function hashSeed(seed) {
  let h = 2166136261;
  const s = String(seed || Date.now());
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(a) {
  return function() {
    let t = a += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function impostorRandom(gs) {
  gs.rngCursor = (gs.rngCursor || 0) + 1;
  return mulberry32(hashSeed(`${gs.seed}:${gs.rngCursor}`))();
}

function impostorShuffle(gs, items) {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(impostorRandom(gs) * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function impostorCountFor(playerCount) {
  if (playerCount >= 21) return 4;
  if (playerCount >= 11) return 3;
  if (playerCount >= 6) return 2;
  if (playerCount >= 3) return 1;
  return 0;
}

function impostorPlayerById(id) {
  return state.players.find(p => p.id === id);
}

function impostorRoster(gs) {
  return (gs.players || []).map(sp => {
    const live = impostorPlayerById(sp.id);
    return { ...sp, name:live?.name || sp.name, team:live?.team || sp.team, connected:!!live?.connected, points:live?.points || 0 };
  });
}

function impostorAlivePlayers(gs, connectedOnly=false) {
  const eliminated = new Set(gs.eliminated || []);
  return impostorRoster(gs).filter(p => !eliminated.has(p.id) && (!connectedOnly || p.connected));
}

function impostorAliveIds(gs, connectedOnly=false) {
  return impostorAlivePlayers(gs, connectedOnly).map(p => p.id);
}

function impostorName(id) {
  return impostorPlayerById(id)?.name || state.gameState?.players?.find(p => p.id === id)?.name || id;
}

function impostorPickPair(gs, excludeKey=null) {
  const pool = IMPOSTOR_WORD_BANK.map(pair => {
    const word = pair.word || pair[0];
    const hint = pair.hint || pair[1];
    return {
      word,
      hint,
      difficulty:pair.difficulty || 'media',
      category:pair.category || 'general',
      key:`${word}:${hint}`,
    };
  });
  const usable = pool.filter(p => p.key !== excludeKey);
  return (usable.length ? usable : pool)[Math.floor(impostorRandom(gs) * (usable.length ? usable.length : pool.length))];
}

function impostorSetStatus(gs, status, seconds=0, opts={}) {
  if (!IMPOSTOR_STATUSES.includes(status)) throw makeFlowError(`Estado impostor invalido: ${status}`);
  const from = gs.status;
  if (from && !opts.force && from !== status && !(IMPOSTOR_FLOW[from] || []).includes(status)) {
    throw makeFlowError(`Transicion impostor no permitida: ${from} -> ${status}`);
  }
  gs.status = status;
  gs.phase = status;
  gs.phaseStartedAt = Date.now();
  gs.phaseEndsAt = seconds ? Date.now() + seconds * 1000 : null;
  gs.paused = false;
  gs.pausedRemaining = null;
  gs.statusLog = gs.statusLog || [];
  gs.statusLog.unshift({ ts:Date.now(), status, note:opts.note || '' });
  gs.statusLog = gs.statusLog.slice(0, 80);
}

function impostorEnsureGame() {
  const gs = state.gameState;
  if (gs?.type !== 'impostor') throw makeFlowError('No hay partida de El Impostor activa.');
  return gs;
}

function impostorGeneratePair(gs, force=false) {
  if (gs.rolesLocked && !force) throw makeFlowError('No puedes cambiar palabra/pista cuando los roles ya estan repartidos.');
  const prev = gs.wordPairKey || null;
  const pair = impostorPickPair(gs, prev);
  gs.wordPairKey = pair.key;
  gs.word = pair.word;
  gs.hint = pair.hint;
  gs.wordDifficulty = pair.difficulty;
  gs.wordCategory = pair.category;
  gs.normalWord = pair.word;
  gs.impostorWord = pair.hint;
  gs.words = {};
  return pair;
}

function impostorSelectRoles(gs) {
  const alive = impostorAlivePlayers(gs);
  const count = impostorCountFor(alive.length);
  if (!count) throw makeFlowError('El Impostor necesita minimo 3 jugadores conectados.');
  const previous = new Set(gs.previousImpostors || []);
  const fresh = alive.filter(p => !previous.has(p.id));
  const source = fresh.length >= count ? fresh : alive;
  const selected = impostorShuffle(gs, source).slice(0, count).map(p => p.id);
  gs.impostors = selected;
  gs.previousImpostors = [...new Set([...(gs.previousImpostors || []), ...selected])];
  gs.rolesLocked = true;
  gs.words = {};
  alive.forEach(p => { gs.words[p.id] = selected.includes(p.id) ? gs.hint : gs.word; });
}

function impostorBuildTurnOrder(gs) {
  gs.turnOrder = impostorShuffle(gs, impostorAliveIds(gs));
  gs.currentTurnIndex = 0;
}

function impostorCurrentTurn(gs) {
  const id = (gs.turnOrder || [])[gs.currentTurnIndex || 0] || null;
  return id ? { id, name:impostorName(id) } : null;
}

function impostorPublicState(gs) {
  const alive = impostorAlivePlayers(gs);
  const aliveIds = new Set(alive.map(p => p.id));
  const votes = gs.votes || {};
  const validReadyCount = Object.keys(gs.readyToVote || {}).filter(id => aliveIds.has(id)).length;
  const validVoteCount = Object.keys(votes).filter(id => aliveIds.has(id)).length;
  const ended = gs.status === 'IMPOSTOR_GAME_END';
  const revealReady = ['IMPOSTOR_ELIMINATION','IMPOSTOR_CHECK_WIN','IMPOSTOR_ROUND_END','IMPOSTOR_GAME_END'].includes(gs.status);
  return {
    type:'impostor',
    status:gs.status,
    phase:gs.status,
    round:gs.round || 1,
    phaseEndsAt:gs.phaseEndsAt,
    paused:!!gs.paused,
    aliveCount:alive.length,
    eliminated:(gs.eliminated || []).map(id => ({ id, name:impostorName(id), wasImpostor: revealReady ? (gs.impostors || []).includes(id) : undefined })),
    currentTurn:impostorCurrentTurn(gs),
    turnNumber:(gs.currentTurnIndex || 0) + 1,
    turnTotal:(gs.turnOrder || []).length,
    readyCount:Math.min(validReadyCount, aliveIds.size),
    voteCount:Math.min(validVoteCount, aliveIds.size),
    voteTotal:aliveIds.size,
    tiebreak:gs.tieBreak?.active ? { candidates:(gs.tieBreak.candidates || []).map(id => ({ id, name:impostorName(id) })), round:gs.tieBreak.round } : null,
    pendingElimination:gs.pendingElimination ? { id:gs.pendingElimination, name:impostorName(gs.pendingElimination), wasImpostor:revealReady ? (gs.impostors || []).includes(gs.pendingElimination) : undefined } : null,
    lastVoteTally:gs.status === 'IMPOSTOR_VOTE_RESULTS' || revealReady ? gs.lastVoteTallyPublic : null,
    voteLeaders:gs.status === 'IMPOSTOR_VOTE_RESULTS' || revealReady ? gs.voteLeadersPublic || [] : [],
    winner:ended ? gs.winner : null,
    word:ended ? gs.word : null,
    hint:ended ? gs.hint : null,
    wordCategory:ended ? gs.wordCategory : null,
    wordDifficulty:ended ? gs.wordDifficulty : null,
    impostors:ended ? (gs.impostors || []).map(id => ({ id, name:impostorName(id) })) : [],
    scoreEvents:ended ? (gs.scoreEvents || []) : [],
    lastRoundDeltas:ended ? (gs.lastRoundDeltas || []) : [],
    pointsSnapshot:gs.pointsSnapshot || {},
  };
}

function impostorAdminState(gs) {
  return {
    ...impostorPublicState(gs),
    seed:gs.seed,
    word:gs.word,
    hint:gs.hint,
    wordCategory:gs.wordCategory,
    wordDifficulty:gs.wordDifficulty,
    rolesLocked:!!gs.rolesLocked,
    impostors:(gs.impostors || []).map(id => ({ id, name:impostorName(id) })),
    players:impostorRoster(gs).map(p => ({ ...p, eliminated:(gs.eliminated || []).includes(p.id), impostor:(gs.impostors || []).includes(p.id) })),
    nextSafeAction:impostorNextLabel(gs),
    statusLog:gs.statusLog || [],
  };
}

function impostorPrivateState(playerId, gs) {
  const player = impostorRoster(gs).find(p => p.id === playerId);
  const eliminated = (gs.eliminated || []).includes(playerId);
  const isImpostor = (gs.impostors || []).includes(playerId);
  const activeVoteIds = gs.tieBreak?.active ? (gs.tieBreak.candidates || []) : impostorAliveIds(gs);
  const candidates = activeVoteIds
    .filter(id => id !== playerId && !(gs.eliminated || []).includes(id))
    .map(id => ({ id, name:impostorName(id) }));
  return {
    type:'impostor',
    status:gs.status,
    phase:gs.status,
    label:isImpostor ? 'PISTA' : 'PALABRA',
    secret:gs.rolesLocked ? (isImpostor ? gs.hint : gs.word) : null,
    word:gs.rolesLocked ? (isImpostor ? gs.hint : gs.word) : null,
    phaseEndsAt:gs.phaseEndsAt,
    round:gs.round || 1,
    eliminated,
    inGame:!!player,
    isTurn:impostorCurrentTurn(gs)?.id === playerId && gs.status === 'IMPOSTOR_TURN_ACTIVE',
    currentTurn:impostorCurrentTurn(gs),
    canReady:gs.status === 'IMPOSTOR_DISCUSSION' && !eliminated,
    ready:!!gs.readyToVote?.[playerId],
    canVote:gs.status === 'IMPOSTOR_VOTING' && !eliminated && !gs.votes?.[playerId],
    voted:!!gs.votes?.[playerId],
    voteCandidates:candidates,
    winner:gs.status === 'IMPOSTOR_GAME_END' ? gs.winner : null,
  };
}

function impostorNextLabel(gs) {
  const labels = {
    IMPOSTOR_LOBBY:'Generar/confirmar palabra',
    IMPOSTOR_GENERATING:'Repartir roles',
    IMPOSTOR_ROLE_REVEAL:'Empezar turnos',
    IMPOSTOR_TURN_BRIEF:'Activar turno',
    IMPOSTOR_TURN_ACTIVE:'Cerrar turno',
    IMPOSTOR_TURN_RESULT:'Siguiente turno/debate',
    IMPOSTOR_DISCUSSION:'Abrir votacion',
    IMPOSTOR_VOTING:'Cerrar votacion',
    IMPOSTOR_VOTE_RESULTS:'Resolver resultado',
    IMPOSTOR_ELIMINATION:'Comprobar victoria',
    IMPOSTOR_CHECK_WIN:'Cerrar o nueva ronda',
    IMPOSTOR_ROUND_END:'Nueva ronda',
    IMPOSTOR_GAME_END:'Partida cerrada',
  };
  return labels[gs.status] || 'Siguiente';
}

function startImpostor() {
  const connected = state.players.filter(p => p.connected);
  if (connected.length < 3) throw makeFlowError('El Impostor necesita minimo 3 jugadores conectados.');
  clearPlayerTeams();
  const snap = {};
  state.players.forEach(p => { snap[p.id] = p.points || 0; });
  const seed = `imp-${Date.now()}-${Math.floor(Math.random()*100000)}`;
  const gs = {
    type:'impostor',
    gameId:seed,
    seed,
    rngCursor:0,
    status:null,
    phase:null,
    players:connected.map(p => ({ id:p.id, name:p.name, team:p.team, joinedAt:p.joinedAt || Date.now() })),
    impostors:[],
    previousImpostors:[],
    eliminated:[],
    turnOrder:[],
    currentTurnIndex:0,
    round:1,
    votes:{},
    voteHistory:[],
    readyToVote:{},
    tieBreak:null,
    pendingElimination:null,
    winner:null,
    rolesLocked:false,
    payoutIds:[],
    pointsSnapshot:snap,
    statusLog:[],
  };
  state.gameState = gs;
  state.activeGame = 'EL IMPOSTOR';
  markGamePlayed(gameByIdOrName('impostor'));
  impostorGeneratePair(gs, true);
  impostorSetStatus(gs, 'IMPOSTOR_LOBBY', 0, { force:true, note:'Partida creada' });
}

// ── EL PINTAMONAS ──────────────────────────────────────────
function pintaNorm(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // sin tildes
    .replace(/[^a-z0-9ñ ]/g, ' ')                     // sin puntuación
    .replace(/\s+/g, ' ')                             // espacios colapsados
    .trim();
}

function pintaConnected() {
  return state.players.filter(p => p.connected);
}

// Elige dibujante: todos dibujan una vez antes de repetir; nunca dos seguidos.
function pintaPickDrawer(gs) {
  const connected = pintaConnected();
  if (!connected.length) return null;
  let pool = connected.filter(p => !(gs.drawnCycle || []).includes(p.id));
  if (!pool.length) { gs.drawnCycle = []; pool = connected.slice(); }
  // Evita repetir al último dibujante si hay alternativa
  if (gs.drawerId && pool.length > 1) pool = pool.filter(p => p.id !== gs.drawerId);
  return pool[Math.floor(Math.random() * pool.length)] || null;
}

function startPintamonas() {
  const connected = pintaConnected();
  if (connected.length < 2) return;
  clearPlayerTeams();
  const snap = {};
  state.players.forEach(p => { snap[p.id] = p.points || 0; });
  state.gameState = {
    type:'pintamonas',
    status:'PINTAMONAS_LOBBY',
    round:0,
    totalRounds: connected.length,        // un ciclo completo: todos dibujan una vez
    drawerId:null, drawerName:null,
    word:null, category:null,
    drawnCycle:[],                         // ids que ya han dibujado en el ciclo actual
    strokes:[],                            // trazos normalizados (0..1) de la ronda
    chat:[],                               // historial de chat de la ronda
    guesses:{},                            // playerId → { rank, points, at, name }
    hints:{ category:false, first:false, length:false },
    scores:{},                            // puntos acumulados del juego por jugador
    lastRoundDeltas:null,
    pointsSnapshot:snap,
    genEndsAt:null, prepEndsAt:null, endsAt:null, roundEndsAt:null,
    startedAt:Date.now(),
  };
  // Arranca el primer ciclo tras una breve presentación del lobby
  state.gameState.lobbyEndsAt = Date.now() + 4200;
  pushState();
}

function pintaBeginRound(gs) {
  const drawer = pintaPickDrawer(gs);
  if (!drawer) { pintaGameEnd(gs); return; }
  const pick = PINTA_WORDS[Math.floor(Math.random() * PINTA_WORDS.length)];
  gs.round += 1;
  gs.drawerId = drawer.id;
  gs.drawerName = drawer.name;
  if (!gs.drawnCycle.includes(drawer.id)) gs.drawnCycle.push(drawer.id);
  gs.word = pick.word;          // respuesta a adivinar (sin paréntesis)
  gs.display = pick.display;    // texto completo (con la pista para el dibujante)
  gs.diff = pick.diff || 2;
  gs.category = pick.cat;
  gs.strokes = [];
  gs.chat = [];
  gs.guesses = {};
  gs.hints = { category:false, first:false, length:false };
  gs.status = 'PINTAMONAS_GENERATING';
  gs.genEndsAt = Date.now() + PINTA.GEN_MS;
  gs.prepEndsAt = null; gs.endsAt = null; gs.roundEndsAt = null;
  // Reparte rol privado (palabra solo al dibujante)
  pushPintaPrivate();
  pushState();
}

function pintaToPreparation(gs) {
  gs.status = 'PINTAMONAS_PREPARATION';
  gs.prepEndsAt = Date.now() + PINTA.PREP_MS;
  pushPintaPrivate();
  pushState();
}

function pintaToDrawing(gs) {
  gs.status = 'PINTAMONAS_DRAWING';
  gs.endsAt = Date.now() + PINTA.DRAW_MS;
  pushPintaPrivate();
  pushState();
}

// Reparte estado privado a cada jugador (solo el dibujante ve la palabra)
function pushPintaPrivate() {
  state.players.filter(p => p.connected).forEach(p => {
    sendToPlayer(p.id, { type:'player_state', data:playerPrivateState(p.id) });
  });
}

// Número de adivinadores potenciales (todos menos el dibujante)
function pintaGuesserCount() {
  return pintaConnected().filter(p => p.id !== state.gameState.drawerId).length;
}

function pintaChat(playerId, text) {
  const gs = state.gameState;
  if (!gs || gs.type !== 'pintamonas' || gs.status !== 'PINTAMONAS_DRAWING') return;
  const p = state.players.find(pl => pl.id === playerId);
  if (!p) return;
  const raw = String(text || '').slice(0, 120).trim();
  if (!raw) return;
  const isDrawer = playerId === gs.drawerId;
  const already = !!gs.guesses[playerId];
  const norm = pintaNorm(raw);
  const target = pintaNorm(gs.word);
  const targetFull = pintaNorm(gs.display || gs.word);
  const isHit = norm === target || norm === targetFull;

  // Acierto: solo adivinadores que aún no han acertado
  if (!isDrawer && !already && isHit) {
    const rank = Object.keys(gs.guesses).length + 1;
    const pts = PINTA.POINTS[rank - 1] || PINTA.POINTS_REST;
    gs.guesses[playerId] = { rank, points:pts, at:Date.now(), name:p.name };
    p.points = (p.points || 0) + pts;
    gs.scores[playerId] = (gs.scores[playerId] || 0) + pts;
    // El dibujante gana por cada acierto
    const drawer = state.players.find(pl => pl.id === gs.drawerId);
    if (drawer) {
      drawer.points = (drawer.points || 0) + PINTA.DRAWER_PER;
      gs.scores[gs.drawerId] = (gs.scores[gs.drawerId] || 0) + PINTA.DRAWER_PER;
    }
    const sys = { id:`s${Date.now()}_${rank}`, system:true, correct:true, name:p.name, text:`${p.name} ha acertado la palabra`, at:Date.now() };
    gs.chat.push(sys);
    broadcast({ type:'pinta_event', kind:'chat', msg:sys });
    broadcast({ type:'pinta_event', kind:'correct', name:p.name, rank, points:pts,
      hits:Object.keys(gs.guesses).length, total:pintaGuesserCount() });
    pushPintaPrivate();
    pushState();
    // ¿Todos han acertado?
    if (Object.keys(gs.guesses).length >= pintaGuesserCount()) pintaEndRound(gs, 'all');
    return;
  }

  // El dibujante no puede chivar la palabra
  if (isDrawer && isHit) return;
  // Quien ya acertó no sigue enviando mensajes
  if (already) return;

  const m = { id:`m${Date.now()}_${Math.random().toString(36).slice(2,6)}`, playerId, name:p.name, text:raw, at:Date.now(), drawer:isDrawer };
  gs.chat.push(m);
  if (gs.chat.length > 80) gs.chat.shift();
  broadcast({ type:'pinta_event', kind:'chat', msg:m });
}

// Revela pistas según el tiempo restante
function pintaCheckHints(gs) {
  const left = gs.endsAt - Date.now();
  const fire = (key, sound) => { gs.hints[key] = true; broadcast({ type:'pinta_event', kind:'hint', which:key }); pushState(); };
  if (!gs.hints.category && left <= PINTA.HINT_CAT) fire('category');
  if (!gs.hints.first && left <= PINTA.HINT_FIRST) fire('first');
  if (!gs.hints.length && left <= PINTA.HINT_LEN) fire('length');
}

function pintaEndRound(gs, reason) {
  if (gs.status === 'PINTAMONAS_ROUND_END') return;
  gs.status = 'PINTAMONAS_ROUND_END';
  gs.roundEndsAt = Date.now() + PINTA.END_MS;
  gs.endReason = reason;
  // Clasificación provisional acumulada del juego
  const standings = pintaStandings(gs);
  const deltas = Object.entries(gs.guesses).map(([id, g]) => ({ id, name:g.name, delta:g.points, rank:g.rank }));
  if (gs.drawerId && Object.keys(gs.guesses).length) {
    deltas.push({ id:gs.drawerId, name:gs.drawerName, delta:Object.keys(gs.guesses).length * PINTA.DRAWER_PER, drawer:true });
  }
  gs.lastRoundDeltas = deltas;
  gs.lastStandings = standings;
  // La TV reproduce el timelapse con todos los trazos
  broadcast({ type:'pinta_round_end', word:gs.word, category:gs.category,
    strokes:gs.strokes, deltas, standings,
    guessers:Object.values(gs.guesses).sort((a,b)=>a.rank-b.rank) });
  pushPintaPrivate();
  pushState();
}

function pintaStandings(gs) {
  return pintaConnected()
    .map(p => ({ id:p.id, name:p.name, team:p.team, score:gs.scores[p.id] || 0, points:p.points || 0 }))
    .sort((a, b) => b.score - a.score || b.points - a.points);
}

function pintaGameEnd(gs) {
  gs.status = 'PINTAMONAS_GAME_END';
  gs.endsAt = null; gs.roundEndsAt = null;
  gs.finalStandings = pintaStandings(gs);
  broadcast({ type:'pinta_event', kind:'gameend', standings:gs.finalStandings });
  pushPintaPrivate();
  pushState();
}

function pintaNextOrEnd(gs) {
  if (gs.round >= gs.totalRounds) { pintaGameEnd(gs); return; }
  pintaBeginRound(gs);
}

// Bucle de tiempo del Pintamonas
function pintaTick() {
  const gs = state.gameState;
  if (!gs || gs.type !== 'pintamonas') return;
  const now = Date.now();
  switch (gs.status) {
    case 'PINTAMONAS_LOBBY':
      if (gs.lobbyEndsAt && now >= gs.lobbyEndsAt) pintaBeginRound(gs);
      break;
    case 'PINTAMONAS_GENERATING':
      if (gs.genEndsAt && now >= gs.genEndsAt) pintaToPreparation(gs);
      break;
    case 'PINTAMONAS_PREPARATION':
      if (gs.prepEndsAt && now >= gs.prepEndsAt) pintaToDrawing(gs);
      break;
    case 'PINTAMONAS_DRAWING':
      pintaCheckHints(gs);
      if (gs.endsAt && now >= gs.endsAt) pintaEndRound(gs, 'time');
      break;
    case 'PINTAMONAS_ROUND_END':
      if (gs.roundEndsAt && now >= gs.roundEndsAt) pintaNextOrEnd(gs);
      break;
  }
}

function shuffleArr(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── MENTIROSO ──────────────────────────────────────────────
// ── CASO CERRADO ───────────────────────────────────────────
// Motor digital real de El Mentiroso. Mantiene cartas fisicas como assets y
// nunca expone manos privadas fuera de playerPrivateState.
function mentirosoCreateDeck() {
  const deck = [];
  MENTIROSO_SUITS.forEach(suit => {
    MENTIROSO_RANKS.forEach(rank => {
      deck.push({
        id:`${rank.id}${suit.id}`,
        rank:rank.id,
        rankLabel:rank.label,
        rankPlural:rank.plural,
        suit:suit.id,
        suitLabel:suit.label,
        image:`/assets/cards/${rank.id}${suit.id}.png`,
      });
    });
  });
  return deck;
}

function mentirosoRankInfo(rankId) {
  return MENTIROSO_RANKS.find(r => r.id === rankId) || MENTIROSO_RANKS[0];
}

function mentirosoRoundRank(gs) {
  return mentirosoRankInfo(gs.roundRank || MENTIROSO_RANKS[0].id);
}

function mentirosoCardPublic(card) {
  return card ? {
    id:card.id,
    rank:card.rank,
    rankLabel:card.rankLabel,
    suit:card.suit,
    suitLabel:card.suitLabel,
    image:card.image,
  } : null;
}

// ── MENTIROSO FINAL ENGINE BINDINGS ─────────────────────────────
function mentirosoLivePlayers() {
  return state.players
    .filter(p => p.connected)
    .map(p => ({ id:p.id, name:p.name, connected:!!p.connected }));
}

function startMentiroso() {
  const live = mentirosoLivePlayers();
  const snap = state.gameState?.pointsSnapshot || {};
  if (live.length < 3) throw makeFlowError('El Mentiroso necesita al menos 3 jugadores conectados.');
  clearPlayerTeams();
  const game = MentirosoEngine.createGame(live);
  game.pointsSnapshot = snap;
  state.gameState = game;
  mentirosoScheduleChallengeClose(game);
  mentirosoPushPrivate();
}

function mentirosoEnsure() {
  const gs = state.gameState;
  if (gs?.type !== 'mentiroso') throw makeFlowError('No hay partida de El Mentiroso activa.');
  try {
    return MentirosoEngine.normalize(gs, state.players);
  } catch (err) {
    throw makeFlowError(err.message, err.status || 400);
  }
}

function mentirosoPlayerName(id) {
  const gs = state.gameState?.type === 'mentiroso' ? state.gameState : null;
  return gs?.players?.find(p => p.id === id)?.name || state.players.find(p => p.id === id)?.name || 'Jugador';
}

function mentirosoApplyPointEvents(gs, prevReveal=null) {
  if (!gs.lastReveal || prevReveal?.id === gs.lastReveal.id) return;
  const challenger = state.players.find(p => p.id === gs.lastReveal.challengerId);
  if (!challenger) return;
  if (gs.lastReveal.wasLie) {
    challenger.points = Math.max(0, (challenger.points || 0) + MENTIROSO_POINTS.correctChallenge);
  } else {
    challenger.points = Math.max(0, (challenger.points || 0) + MENTIROSO_POINTS.wrongChallenge);
  }
}

function mentirosoPublicState(gs) {
  return MentirosoEngine.publicState(MentirosoEngine.normalize(gs, state.players));
}

function mentirosoPrivateState(playerId, gs) {
  return MentirosoEngine.privateState(MentirosoEngine.normalize(gs, state.players), playerId);
}

function mentirosoPushPrivate() {
  state.players.filter(p => p.connected).forEach(p => {
    const ps = playerPrivateState(p.id);
    if (ps.type) sendToPlayer(p.id, { type:'player_state', data:ps });
  });
}

function mentirosoNextSafeAction(gs=mentirosoEnsure()) {
  return MentirosoEngine.publicState(gs).nextSafeActionId
    ? { action:MentirosoEngine.publicState(gs).nextSafeActionId, label:MentirosoEngine.publicState(gs).nextSafeAction }
    : { action:'wait', label:'Esperando jugadores' };
}

function mentirosoRunSafeAction() {
  const gs = mentirosoEnsure();
  const action = MentirosoEngine.publicState(gs).nextSafeActionId;
  if (action === 'resume') return mentirosoResume(gs);
  if (action === 'close_window') return mentirosoPassTurn(gs);
  if (action === 'next_turn') return mentirosoAdvanceTurn(gs);
  if (action === 'results') {
    state.round = { ...(state.round || {}), resultReady:true, pointsApplied:true, winner:{ label:mentirosoPlayerName(gs.winnerId) } };
    setPhase('RESULTS', { force:true });
  }
  return mentirosoPublicState(gs);
}

function mentirosoRegisterPlay(playerId, payload={}) {
  const gs = mentirosoEnsure();
  try {
    MentirosoEngine.playCards(gs, playerId, {
      cardIds:payload.cardIds,
      declaredRank:payload.declaredRank,
      declaredCount:payload.declaredCount ?? payload.count,
    });
    mentirosoScheduleChallengeClose(gs);
    return mentirosoPublicState(gs);
  } catch (err) {
    throw makeFlowError(err.message, err.status || 400);
  }
}

function mentirosoChallenge(playerId) {
  const gs = mentirosoEnsure();
  const prevReveal = gs.lastReveal;
  try {
    MentirosoEngine.challenge(gs, playerId);
    mentirosoApplyPointEvents(gs, prevReveal);
    mentirosoSchedulePenaltyAdvance(gs);
    return mentirosoPublicState(gs);
  } catch (err) {
    throw makeFlowError(err.message, err.status || 400);
  }
}

function mentirosoPassTurn(gs=mentirosoEnsure()) {
  try {
    MentirosoEngine.closeChallengeWindow(gs);
    mentirosoScheduleChallengeClose(gs);
    return mentirosoPublicState(gs);
  } catch (err) {
    throw makeFlowError(err.message, err.status || 400);
  }
}

function mentirosoAdvanceTurn(gs=mentirosoEnsure()) {
  try {
    if (gs.status === MentirosoEngine.STATUS.PENALTY) {
      MentirosoEngine.advanceTurn(gs);
    }
    if (gs.status === MentirosoEngine.STATUS.END) return mentirosoFinish(gs);
    mentirosoScheduleChallengeClose(gs);
    return mentirosoPublicState(gs);
  } catch (err) {
    throw makeFlowError(err.message, err.status || 400);
  }
}

function mentirosoStandings(gs) {
  return MentirosoEngine.standings(mentirosoEnsure());
}

function mentirosoRoundEnd(gs, winnerId) {
  return mentirosoFinish(MentirosoEngine.finishGame(mentirosoEnsure(), winnerId));
}

function mentirosoFinish(gs=mentirosoEnsure()) {
  if (!gs.winnerId) {
    const zero = gs.players.find(p => (gs.hands[p.id] || []).length === 0);
    if (!zero) throw makeFlowError('No se puede terminar sin ganador con 0 cartas.');
    MentirosoEngine.finishGame(gs, zero.id);
  }
  if (!gs.payoutApplied) {
    const standings = MentirosoEngine.standings(gs);
    const awards = [MENTIROSO_POINTS.winner, MENTIROSO_POINTS.second, MENTIROSO_POINTS.third];
    standings.slice(0, 3).forEach((row, idx) => {
      const p = state.players.find(pl => pl.id === row.id);
      if (p) p.points = (p.points || 0) + awards[idx];
      row.award = awards[idx];
    });
    gs.placements = standings;
    gs.payoutApplied = true;
    gs.payoutsApplied = true;
    gs.lastRoundDeltas = snapshotResults();
    state.round = { ...(state.round || {}), resultReady:true, pointsApplied:true, winner:{ label:mentirosoPlayerName(gs.winnerId) } };
    markGamePlayed(gameByIdOrName('mentiroso'));
  }
  return mentirosoPublicState(gs);
}

function mentirosoForceWinner() {
  throw makeFlowError('El ganador solo puede salir del flujo automatico de cartas.');
}

function mentirosoPause(gs=mentirosoEnsure()) {
  MentirosoEngine.pause(gs);
  return mentirosoPublicState(gs);
}

function mentirosoResume(gs=mentirosoEnsure()) {
  MentirosoEngine.resume(gs);
  mentirosoScheduleChallengeClose(gs);
  return mentirosoPublicState(gs);
}

function mentirosoSafeReset() {
  startMentiroso();
  return mentirosoPublicState(state.gameState);
}

function mentirosoScheduleChallengeClose(gs=state.gameState) {
  if (mentirosoChallengeTimer) clearTimeout(mentirosoChallengeTimer);
  mentirosoChallengeTimer = null;
  if (!gs || gs.type !== 'mentiroso' || gs.status !== MentirosoEngine.STATUS.CHALLENGE || gs.challengerId || gs.paused || !gs.challengeWindowEndsAt) return;
  const ms = Math.max(0, gs.challengeWindowEndsAt - Date.now());
  mentirosoChallengeTimer = setTimeout(() => {
    try {
      const live = state.gameState;
      if (live?.type === 'mentiroso' && live.status === MentirosoEngine.STATUS.CHALLENGE && !live.challengerId && !live.paused) {
        MentirosoEngine.closeChallengeWindow(live);
        pushState();
        mentirosoPushPrivate();
      }
    } catch (err) {
      addAdminLog(`Mentiroso auto avance fallo: ${err.message}`, 'warn');
    }
  }, ms);
}

function mentirosoSchedulePenaltyAdvance(gs=state.gameState) {
  if (mentirosoPenaltyTimer) clearTimeout(mentirosoPenaltyTimer);
  mentirosoPenaltyTimer = null;
  if (!gs || gs.type !== 'mentiroso' || gs.paused || gs.status !== MentirosoEngine.STATUS.PENALTY) return;
  mentirosoPenaltyTimer = setTimeout(() => {
    try {
      const live = state.gameState;
      if (!live || live.type !== 'mentiroso' || live.paused || live.status !== MentirosoEngine.STATUS.PENALTY) return;
      MentirosoEngine.advanceTurn(live);
      if (live.status === MentirosoEngine.STATUS.END) mentirosoFinish(live);
      pushState();
      mentirosoPushPrivate();
    } catch (err) {
      addAdminLog(`Mentiroso post-penalty avance fallo: ${err.message}`, 'warn');
    }
  }, MENTIROSO_PENALTY_MS);
}

// ── CONTRABANDO ────────────────────────────────────────────
function casoPickCase(used=[]) {
  const pool = CASO_RICH_CASES.filter(c => !used.includes(c.id));
  const src = pool.length ? pool : CASO_RICH_CASES;
  const raw = src[Math.floor(Math.random() * src.length)];
  const isGuilty = Math.random() < .5;
  const truth = isGuilty ? 'GUILTY' : 'INNOCENT';
  return {
    id:raw.id, titulo:raw.titulo, title:raw.titulo, desc:raw.desc, accusation:raw.desc,
    setting:raw.setting, evidencias:raw.evidencias.slice(), evidence:raw.evidencias.slice(),
    truth, isGuilty, truthText:isGuilty ? raw.guilty : raw.innocent, altText:isGuilty ? raw.innocent : raw.guilty,
    witnessStatements:(raw.evidencias || []).map((e, i) => i === 0 ? `Vi algo relacionado con "${e}".` : `Recuerdo "${e}", pero no estoy seguro del orden.`),
    prosecutorInfo:isGuilty ? 'La linea fuerte es demostrar intencion y oportunidad.' : 'Tus pruebas son buenas, pero hay una explicacion alternativa.',
    defenseInfo:isGuilty ? 'Busca duda razonable y minimiza las pruebas.' : 'Tu cliente es inocente: insiste en la explicacion alternativa.',
    accusedInfo:isGuilty ? 'Lo hiciste, pero no admitas el detalle central.' : 'No lo hiciste: manten la coartada y no inventes demasiado.',
    difficulty:raw.difficulty || 'media',
  };
}

function casoNormalizePhase(phase) {
  const p = String(phase || '').toUpperCase();
  const aliases = {
    SETUP:'CASO_SETUP',
    CASE_GENERATION:'CASO_CASE_GENERATION',
    ROLE_ASSIGNMENT:'CASO_ROLE_ASSIGNMENT',
    PRIVATE_BRIEFING:'CASO_PRIVATE_BRIEFING',
    PREPARATION:'CASO_PREPARATION',
    OPENING:'CASO_OPENING',
    PROSECUTION:'CASO_PROSECUTION',
    DEFENSE:'CASO_DEFENSE',
    WITNESSES:'CASO_WITNESSES',
    CROSS_EXAMINATION:'CASO_CROSS_EXAMINATION',
    FINAL_STATEMENTS:'CASO_FINAL_STATEMENTS',
    JURY_DELIBERATION:'CASO_JURY_DELIBERATION',
    VOTING:'CASO_VOTING',
    REVEAL:'CASO_REVEAL',
    RESULTS:'CASO_RESULTS',
    GAME_END:'CASO_GAME_END',
    BRIEFING:'CASO_PRIVATE_BRIEFING',
    ALEGATOS:'CASO_FINAL_STATEMENTS',
    PREGUNTAS:'CASO_CROSS_EXAMINATION',
    VEREDICTO:'CASO_VOTING',
    SENTENCIA:'CASO_REVEAL',
  };
  return CASO_PHASES.includes(p) ? p : (aliases[p] || 'CASO_SETUP');
}

function casoRoleName(role) {
  return ({ accused:'ACUSADO', defense:'DEFENSA', prosecutor:'FISCAL', witness:'TESTIGO', jury:'JURADO' })[role] || 'JURADO';
}

function casoAssignRoles(players) {
  const pool = shuffleArr(players);
  const roles = { accusedId:null, defenseId:null, prosecutorId:null, witnessIds:[], juryIds:[] };
  if (pool.length < 5) throw makeFlowError('Caso Cerrado necesita al menos 5 jugadores conectados.');
  roles.accusedId = pool[0]?.id || null;
  roles.defenseId = pool[1]?.id || null;
  roles.prosecutorId = pool[2]?.id || null;
  const witnessCount = pool.length >= 9 ? 3 : (pool.length >= 6 ? 2 : 1);
  for (let i = 0; i < witnessCount; i++) if (pool[3 + i]) roles.witnessIds.push(pool[3 + i].id);
  pool.slice(3 + witnessCount).forEach(p => roles.juryIds.push(p.id));
  const all = [roles.accusedId, roles.defenseId, roles.prosecutorId, ...roles.witnessIds, ...roles.juryIds].filter(Boolean);
  if (new Set(all).size !== all.length) throw makeFlowError('Asignacion de Caso Cerrado invalida: rol duplicado.');
  if (!roles.juryIds.length) throw makeFlowError('Caso Cerrado necesita al menos un jurado.');
  return roles;
}

function casoBuildBriefings(roles, caso) {
  const b = {};
  if (roles.accusedId) b[roles.accusedId] = {
    role:'accused', title:'Eres el ACUSADO', isGuilty:caso.isGuilty,
    mission:caso.isGuilty ? 'Si, lo hiciste. Convence al jurado de que eres inocente sin sobreactuar.' : 'No lo hiciste. Defiende tu inocencia con seguridad.',
    hint:caso.isGuilty ? 'Admite un detalle pequeno, niega lo importante y prepara coartada.' : 'Cuenta donde estabas realmente y manten una version firme.',
    accusedInfo:caso.accusedInfo,
  };
  if (roles.defenseId) b[roles.defenseId] = {
    role:'defense', title:'Eres la DEFENSA', isGuilty:caso.isGuilty,
    mission:'Tu objetivo es absolver al acusado, sea culpable o inocente.',
    hint:caso.isGuilty ? 'Desvia hacia dudas razonables, fallos de prueba y otros sospechosos.' : 'Tu cliente es inocente. Ataca contradicciones y exageraciones.',
    defenseInfo:caso.defenseInfo,
  };
  if (roles.prosecutorId) b[roles.prosecutorId] = {
    role:'prosecutor', title:'Eres el FISCAL',
    mission:'Acusa con todo. Construye una historia convincente para declarar culpable.',
    hint:'Habla con energia. Pide una condena clara.',
    evidence:caso.evidencias,
    strongHint:caso.isGuilty ? 'Hay indicios solidos, pero no digas que sabes la verdad.' : 'Tus pruebas son circunstanciales. Hazlas sonar definitivas.',
    prosecutorInfo:caso.prosecutorInfo,
  };
  roles.witnessIds.forEach((id, idx) => {
    const fragments = ['Viste algo raro cerca del lugar.', 'Conoces al acusado y tienes una anecdota util.', 'Recuerdas un detalle pequeno que puede cambiar el caso.'];
    b[id] = {
      role:'witness', title:`Eres TESTIGO ${idx + 1}`,
      mission:'Cuando te llamen, declara con seguridad durante unos segundos.',
      hint:fragments[idx % fragments.length],
      partialClue:idx === 0 ? `Una prueba clave: "${caso.evidencias[0] || '-'}"` : 'Tu recuerdo es incompleto. Improvisa sin contradecirte.',
      witnessStatement:caso.witnessStatements?.[idx] || null,
      truthAligned:idx === 0 || Math.random() < .55,
    };
  });
  roles.juryIds.forEach(id => {
    b[id] = { role:'jury', title:'Eres JURADO', mission:'Escucha el juicio. Al final votaras culpable o inocente.', hint:'No sabes la verdad. Decide por lo que oigas.' };
  });
  return b;
}

function casoSetPhase(gs, phase) {
  phase = casoNormalizePhase(phase);
  if (!CASO_PHASES.includes(phase)) throw makeFlowError('Fase de Caso Cerrado invalida.');
  gs.phase = phase;
  gs.status = phase;
  gs.phaseLabel = CASO_PHASE_LABELS[phase] || phase;
  gs.paused = false;
  gs.pauseRemainingMs = null;
  gs.phaseEndsAt = CASO_TIMERS[phase] ? Date.now() + CASO_TIMERS[phase] * 1000 : null;
  gs.log = [{ ts:Date.now(), text:`Fase: ${gs.phaseLabel}` }, ...(gs.log || [])].slice(0, 30);
  if (phase === 'CASO_WITNESSES') gs.activeWitnessIdx = 0;
  if (phase === 'CASO_VOTING') gs.veredictoVotes = {};
}

function casoSyncSnapshot(gs) {
  gs.casoGame = {
    gameId:gs.gameId,
    status:gs.status,
    caseId:gs.caso?.id,
    caseData:gs.caso,
    roles:gs.roles,
    players:state.players.map(p => ({ id:p.id, name:p.name, connected:p.connected })),
    phase:gs.phase,
    phaseEndsAt:gs.phaseEndsAt || null,
    votes:gs.veredictoVotes || {},
    verdict:gs.veredicto,
    truthRevealed:!!gs.truthRevealed,
    pointsApplied:!!gs.pointsApplied,
    payoutId:gs.payoutId || null,
    logs:gs.log || [],
  };
  return gs.casoGame;
}

function casoEnsure() {
  const gs = state.gameState;
  if (gs?.type !== 'caso') throw makeFlowError('No hay Caso Cerrado activo.');
  gs.phase = casoNormalizePhase(gs.phase || gs.status);
  gs.status = gs.phase;
  gs.phaseLabel = CASO_PHASE_LABELS[gs.phase] || gs.phase;
  gs.roles = gs.roles || { accusedId:null, defenseId:null, prosecutorId:null, witnessIds:[], juryIds:[] };
  gs.briefings = gs.briefings || {};
  gs.veredictoVotes = gs.veredictoVotes || {};
  gs.log = Array.isArray(gs.log) ? gs.log : [];
  casoSyncSnapshot(gs);
  return gs;
}

function casoVerdict(gs) {
  let guilty = 0, innocent = 0;
  (gs.roles.juryIds || []).forEach(id => {
    const v = gs.veredictoVotes?.[id];
    if (v === 'GUILTY') guilty++;
    if (v === 'INNOCENT') innocent++;
  });
  if (!guilty && !innocent) return null;
  return guilty > innocent ? 'GUILTY' : innocent > guilty ? 'INNOCENT' : (Math.random() < .5 ? 'GUILTY' : 'INNOCENT');
}

function casoApplyPoints(gs) {
  if (gs.pointsApplied) return;
  gs.payoutId = gs.payoutId || `caso-${gs.gameId || Date.now()}-${gs.caso?.id || 'case'}`;
  const truth = gs.caso?.isGuilty ? 'GUILTY' : 'INNOCENT';
  (gs.roles.juryIds || []).forEach(id => {
    if (gs.veredictoVotes?.[id] === truth) {
      const p = state.players.find(pl => pl.id === id);
      if (p) p.points = (p.points || 0) + 30;
    }
  });
  const innocentVotes = Object.values(gs.veredictoVotes || {}).filter(v => v === 'INNOCENT').length;
  const guiltyVotes = Object.values(gs.veredictoVotes || {}).filter(v => v === 'GUILTY').length;
  if (gs.veredicto === 'INNOCENT') [gs.roles.accusedId, gs.roles.defenseId].forEach(id => {
    const p = state.players.find(pl => pl.id === id);
    if (p) p.points = (p.points || 0) + 20 + innocentVotes * 10;
  });
  if (gs.veredicto === 'GUILTY') {
    const p = state.players.find(pl => pl.id === gs.roles.prosecutorId);
    if (p) p.points = (p.points || 0) + 20 + guiltyVotes * 10;
  }
  (gs.roles.witnessIds || []).forEach(id => {
    const p = state.players.find(pl => pl.id === id);
    if (p) p.points = (p.points || 0) + 15;
  });
  gs.pointsApplied = true;
  gs.lastRoundDeltas = snapshotResults();
  state.round = { ...(state.round || {}), resultReady:true, pointsApplied:true, winner:{ label:gs.veredicto === 'GUILTY' ? 'CULPABLE' : 'INOCENTE' } };
  casoSyncSnapshot(gs);
}

function casoPublicState(gs=casoEnsure()) {
  casoSyncSnapshot(gs);
  const truthVisible = !!gs.truthRevealed || gs.phase === 'CASO_RESULTS' || gs.phase === 'CASO_GAME_END';
  const caso = gs.caso ? {
    id:gs.caso.id, titulo:gs.caso.titulo, title:gs.caso.titulo, desc:gs.caso.desc, accusation:gs.caso.desc,
    setting:gs.caso.setting, evidencias:gs.caso.evidencias, evidence:gs.caso.evidencias,
    isGuilty:truthVisible ? gs.caso.isGuilty : null, truth:truthVisible ? gs.caso.truth : null, truthText:truthVisible ? gs.caso.truthText : null,
    difficulty:gs.caso.difficulty,
  } : null;
  const playerNameById = id => state.players.find(p => p.id === id)?.name || id || '-';
  return {
    type:'caso', status:gs.phase, phase:gs.phase, phaseLabel:CASO_PHASE_LABELS[gs.phase] || gs.phase,
    phaseEndsAt:gs.phaseEndsAt || null, paused:!!gs.paused, pauseRemainingMs:gs.pauseRemainingMs || null, caso, caseData:caso,
    roles:{
      accused:gs.roles.accusedId ? { id:gs.roles.accusedId, name:playerNameById(gs.roles.accusedId) } : null,
      defense:gs.roles.defenseId ? { id:gs.roles.defenseId, name:playerNameById(gs.roles.defenseId) } : null,
      prosecutor:gs.roles.prosecutorId ? { id:gs.roles.prosecutorId, name:playerNameById(gs.roles.prosecutorId) } : null,
      witnesses:(gs.roles.witnessIds || []).map(id => ({ id, name:playerNameById(id) })),
      jury:(gs.roles.juryIds || []).map(id => ({ id, name:playerNameById(id) })),
    },
    activeWitnessIdx:gs.activeWitnessIdx || 0,
    voteCount:Object.keys(gs.veredictoVotes || {}).length,
    voteTotal:(gs.roles.juryIds || []).length,
    veredicto:gs.veredicto,
    verdict:gs.veredicto,
    veredictoCounts:{
      culpable:Object.values(gs.veredictoVotes || {}).filter(v => v === 'GUILTY').length,
      inocente:Object.values(gs.veredictoVotes || {}).filter(v => v === 'INNOCENT').length,
    },
    truthRevealed:truthVisible,
    currentWitness:(gs.roles.witnessIds || [])[gs.activeWitnessIdx || 0] ? { id:(gs.roles.witnessIds || [])[gs.activeWitnessIdx || 0], name:playerNameById((gs.roles.witnessIds || [])[gs.activeWitnessIdx || 0]) } : null,
    nextSafeAction:gs.phase === 'CASO_GAME_END' ? 'Caso cerrado' : 'Siguiente fase',
    logs:(gs.log || []).slice(0, 10),
    casoGame:gs.casoGame,
  };
}

function casoPrivateState(playerId, gs=casoEnsure()) {
  const pub = casoPublicState(gs);
  const briefing = gs.briefings?.[playerId] || null;
  return {
    ...pub,
    briefing,
    role:briefing ? casoRoleName(briefing.role) : 'JURADO',
    roleKey:briefing?.role || 'jury',
    canVote:briefing?.role === 'jury' && gs.phase === 'CASO_VOTING' && !gs.veredictoVotes?.[playerId],
    voted:gs.veredictoVotes?.[playerId] || null,
  };
}

function casoNext() {
  const gs = casoEnsure();
  const idx = CASO_PHASES.indexOf(gs.phase);
  if (gs.phase === 'CASO_SETUP') {
    casoSetPhase(gs, 'CASO_CASE_GENERATION');
  } else if (gs.phase === 'CASO_CASE_GENERATION') {
    const connected = state.players.filter(p => p.connected);
    gs.roles = casoAssignRoles(connected);
    gs.briefings = casoBuildBriefings(gs.roles, gs.caso);
    casoSetPhase(gs, 'CASO_ROLE_ASSIGNMENT');
  } else if (gs.phase === 'CASO_ROLE_ASSIGNMENT') {
    casoSetPhase(gs, 'CASO_PRIVATE_BRIEFING');
  } else if (gs.phase === 'CASO_VOTING') {
    gs.veredicto = casoVerdict(gs);
    casoSetPhase(gs, 'CASO_REVEAL');
  } else if (gs.phase === 'CASO_REVEAL') {
    gs.truthRevealed = true;
    if (!gs.veredicto) gs.veredicto = casoVerdict(gs);
    casoApplyPoints(gs);
    casoSetPhase(gs, 'CASO_RESULTS');
    markGamePlayed(gameByIdOrName('caso'));
  } else if (idx >= 0 && idx < CASO_PHASES.length - 1) {
    casoSetPhase(gs, CASO_PHASES[idx + 1]);
  }
  return casoPublicState(gs);
}

function casoRepeatPhase() {
  const gs = casoEnsure();
  casoSetPhase(gs, gs.phase);
  return casoPublicState(gs);
}

function casoPause() {
  const gs = casoEnsure();
  if (gs.phaseEndsAt && !gs.paused) gs.pauseRemainingMs = Math.max(0, gs.phaseEndsAt - Date.now());
  gs.paused = true;
  gs.phaseEndsAt = null;
  gs.log = [{ ts:Date.now(), text:'Pausa del juez' }, ...(gs.log || [])].slice(0, 30);
  return casoPublicState(gs);
}

function casoResume() {
  const gs = casoEnsure();
  gs.paused = false;
  if (gs.pauseRemainingMs) gs.phaseEndsAt = Date.now() + gs.pauseRemainingMs;
  gs.pauseRemainingMs = null;
  gs.log = [{ ts:Date.now(), text:'Juicio reanudado' }, ...(gs.log || [])].slice(0, 30);
  return casoPublicState(gs);
}

function startCaso() {
  const connected = state.players.filter(p => p.connected);
  if (connected.length < 5) throw makeFlowError('Caso Cerrado necesita al menos 5 jugadores conectados.');
  clearPlayerTeams();
  const snap = state.gameState?.pointsSnapshot || {};
  const caso = casoPickCase([]);
  const roles = casoAssignRoles(connected);
  const briefings = casoBuildBriefings(roles, caso);
  state.gameState = {
    type:'caso', gameId:`caso-${Date.now()}`, phase:'CASO_SETUP', status:'CASO_SETUP', phaseLabel:CASO_PHASE_LABELS.CASO_SETUP,
    phaseEndsAt:null, caso, roles,
    briefings, activeWitnessIdx:0, veredictoVotes:{}, veredicto:null, truthRevealed:false, pointsApplied:false, paused:false,
    pointsSnapshot:snap, log:[{ ts:Date.now(), text:`Caso generado: ${caso.titulo}` }],
  };
  casoSetPhase(state.gameState, 'CASO_PRIVATE_BRIEFING');
  state.players.filter(p => p.connected).forEach(p => sendToPlayer(p.id, { type:'player_state', data:playerPrivateState(p.id) }));
}

function startContrabando() {
  const connected = connectedPlayers().slice().sort((a,b)=>(a.joinedAt || 0) - (b.joinedAt || 0));
  if (connected.length < 2) throw makeFlowError('Contrabando necesita al menos 2 jugadores conectados.');
  connected.forEach((p, i) => {
    p.team = i % 2 === 0 ? 'rojo' : 'azul';
    p.teamGameId = 'contrabando';
  });
  const snap = state.gameState.pointsSnapshot || {};
  const teams = ['rojo','azul'].map((id, i) => ({
    id,
    name:CONTRABANDO_TEAM_NAMES[id] || `Banda ${i+1}`,
    color:id,
    box:`CAJA ${String.fromCharCode(65+i)}`,
    playerIds:connected.filter(p => p.team === id).map(p => p.id),
    captainId:null,
  }));
  if (teams.some(t => !t.playerIds.length)) throw makeFlowError('No se pueden crear equipos vacíos.');
  const boxes = {};
  teams.forEach(t => { boxes[t.id] = t.box; });
  const objectives = [];
  for (let i = 0; i < 16; i++) {
    const pool = shuffleArr(CONTRABANDO_ITEMS);
    const itemsByTeam = {};
    const extrasByTeam = {};
    const kindByTeam = {};
    const covertAgentByTeam = {};
    teams.forEach((t, idx) => {
      const kind = contrabandoPickMissionKind(i);
      itemsByTeam[t.id] = pool[(i * teams.length + idx) % pool.length];
      kindByTeam[t.id] = kind.id;
      if (kind.requiresItems === 2) {
        extrasByTeam[t.id] = pool[(i * teams.length + idx + 1) % pool.length];
      }
    });
    objectives.push({ round:i + 1, itemsByTeam, extrasByTeam, kindByTeam, covertAgentByTeam });
  }
  const firstItems = objectives[0]?.itemsByTeam || {};
  const now = Date.now();
  const teamProgress = Object.fromEntries(teams.map(t => [t.id, {
    index:0,
    done:false,
    accepted:0,
    rejected:0,
    routeRejects:0,
    streak:0,
    lastPoints:0,
    routeStartedAt:now,
    lastBreakdown:null,
  }]));
  state.gameState = {
    type:'contrabando',
    gameId:`contrabando_${now}`,
    phase:CONTRABANDO_STATUS.SETUP,
    status:CONTRABANDO_STATUS.SETUP,
    objectives,
    objectiveIndex:0,
    item:Object.values(firstItems)[0] || null,
    itemsByTeam:firstItems,
    prepEndsAt:null,
    totalEndsAt:null,
    timerEnd:null,
    teams,
    boxes,
    captains:Object.fromEntries(teams.map(t => [t.id, null])),
    captainVotes:Object.fromEntries(teams.map(t => [t.id, {}])),
    scores:Object.fromEntries(teams.map(t => [t.id, 0])),
    teamProgress,
    stageCompletions:{},
    submissions: [],
    deliveries: [],
    deliveredOrder: [],
    activity:[{ ts:Date.now(), text:'Canal seguro abierto. Equipos recibiendo cajas.', tone:'system' }],
    logs:[{ ts:Date.now(), text:'Partida Contrabando iniciada. Equipos creados.', tone:'system' }],
    event:null,
    activeEvent:null,
    bonus:null,
    winner: null,
    payoutApplied:false,
    endedAt:null,
    pointsSnapshot: snap,
    // NUEVO — sistemas frenéticos
    tokens: Object.fromEntries(teams.map(t => [t.id, CONTRABANDO_START_TOKENS])),
    missionByTeam: {},                      // misión activa por equipo
    missions: [],
    currentMission: { byTeam:{} },
    missionDeadline: {},                    // deadline para misiones con ventana
    covertAgentByTeam: {},                  // quién es el agente encubierto
    doubleNextByTeam: {},                   // true si el equipo activó duplicar
    blockedNextByTeam: {},                  // true si rival bloqueado por equipo
    shieldByTeam: {},                       // true si equipo tiene escudo
    revealedNextByTeam: {},                 // true si vio el próximo objetivo
    leaderId: null,
    leaderHistory: [],
    finalRush: false,
    priorityMission: null,                  // misión global temporal
    marketWindowEndsAt: null,               // ventana mercado negro
    lastPulseAt: now,
    sfx: null,                              // último efecto a reproducir
  };
  contrabandoAssertTeams(state.gameState);
  contrabandoAssignMissions(state.gameState);
  contrabandoRefreshItems(state.gameState);
  contrabandoSyncAlias(state.gameState);
  broadcast({ type:'game_public', data:safeGameState() });
}

function groupByTeam(players) {
  return players.reduce((acc, p) => {
    if (!p.team) return acc;
    if (!acc[p.team]) acc[p.team] = [];
    acc[p.team].push(p);
    return acc;
  }, {});
}

function contrabandoEnsure() {
  const gs = state.gameState;
  if (gs?.type !== 'contrabando') throw makeFlowError('No hay contrabando activo');
  contrabandoNormalizeState(gs);
  return gs;
}

function contrabandoNormalizeStatus(status) {
  return CONTRABANDO_STATUS_ALIASES[status] || status || CONTRABANDO_STATUS.SETUP;
}

function contrabandoSyncAlias(gs=state.gameState) {
  state.contrabandoGame = gs?.type === 'contrabando' ? gs : null;
}

function contrabandoNormalizeState(gs) {
  if (!gs || gs.type !== 'contrabando') return gs;
  gs.status = contrabandoNormalizeStatus(gs.status || gs.phase);
  gs.phase = gs.status;
  gs.gameId = gs.gameId || `contrabando_${gs.startedAt || Date.now()}`;
  gs.logs = Array.isArray(gs.logs) ? gs.logs : (gs.activity || []);
  gs.deliveries = Array.isArray(gs.deliveries) ? gs.deliveries : (gs.submissions || []);
  gs.missions = Array.isArray(gs.missions) ? gs.missions : [];
  gs.currentMission = gs.currentMission || { byTeam:{} };
  gs.scores = gs.scores || {};
  gs.teams = Array.isArray(gs.teams) ? gs.teams : [];
  gs.captains = gs.captains || {};
  gs.captainVotes = gs.captainVotes || {};
  gs.teams.forEach(t => {
    const members = state.players.filter(p => p.team === t.id && p.teamGameId === 'contrabando').map(p => p.id);
    if (members.length) t.playerIds = members;
    gs.captainVotes[t.id] = gs.captainVotes[t.id] || {};
    const memberSet = new Set(contrabandoTeamPlayerIds(t));
    Object.keys(gs.captainVotes[t.id]).forEach(voterId => {
      const candidateId = gs.captainVotes[t.id][voterId];
      if (!memberSet.has(voterId) || !memberSet.has(candidateId)) delete gs.captainVotes[t.id][voterId];
    });
    const captainId = t.captainId || gs.captains[t.id] || null;
    const validCaptain = captainId && contrabandoTeamPlayerIds(t).includes(captainId);
    const votedCaptain = validCaptain ? captainId : contrabandoResolveCaptainFromVotes(gs, t.id);
    t.captainId = votedCaptain || null;
    gs.captains[t.id] = t.captainId;
  });
  gs.payoutApplied = !!gs.payoutApplied;
  contrabandoSyncAlias(gs);
  return gs;
}

function contrabandoCanTransition(from, to) {
  from = contrabandoNormalizeStatus(from);
  to = contrabandoNormalizeStatus(to);
  return from === to || (CONTRABANDO_TRANSITIONS[from] || []).includes(to);
}

function contrabandoSetStatus(gs, next, opts={}) {
  next = contrabandoNormalizeStatus(next);
  const from = contrabandoNormalizeStatus(gs.status || gs.phase);
  if (!opts.force && !contrabandoCanTransition(from, next)) {
    throw makeFlowError(`Transición Contrabando inválida: ${from} -> ${next}`);
  }
  gs.status = next;
  gs.phase = next;
  gs.phaseStartedAt = Date.now();
  gs.phaseEndsAt = opts.endsAt || null;
  contrabandoSyncAlias(gs);
  return gs;
}

function contrabandoAssertTeams(gs) {
  const teams = gs?.teams || [];
  if (teams.length !== 2) throw makeFlowError('Contrabando necesita exactamente 2 equipos.');
  const ids = new Set(teams.map(t => t.id));
  if (ids.size !== 2) throw makeFlowError('Los equipos de Contrabando no son válidos.');
  teams.forEach(t => {
    const members = state.players.filter(p => p.connected && p.team === t.id && p.teamGameId === 'contrabando');
    if (!members.length) throw makeFlowError(`${t.name || t.id} no tiene jugadores.`);
  });
  return true;
}

function contrabandoCaptainName(gs, teamId) {
  const captainId = gs?.captains?.[teamId] || (gs?.teams || []).find(t => t.id === teamId)?.captainId;
  return state.players.find(p => p.id === captainId)?.name || null;
}

function contrabandoAssertCaptains(gs) {
  contrabandoAssertTeams(gs);
  const missing = [];
  (gs.teams || []).forEach(t => {
    const captainId = gs.captains?.[t.id] || t.captainId;
    if (!captainId || !contrabandoTeamPlayerIds(t).includes(captainId)) missing.push(t.name || t.id);
  });
  if (missing.length) throw makeFlowError(`Selecciona o asigna automaticamente un capitan para cada equipo antes de comenzar la operacion. Pendiente: ${missing.join(', ')}.`);
  return true;
}

function contrabandoCaptainVoteRows(gs, teamId) {
  const team = (gs.teams || []).find(t => t.id === teamId);
  const ids = contrabandoTeamPlayerIds(team);
  const idSet = new Set(ids);
  const votes = gs.captainVotes?.[teamId] || {};
  const counts = Object.fromEntries(ids.map(id => [id, 0]));
  Object.entries(votes).forEach(([voterId, candidateId]) => {
    if (idSet.has(voterId) && idSet.has(candidateId)) counts[candidateId] = (counts[candidateId] || 0) + 1;
  });
  return ids.map(id => {
    const player = state.players.find(p => p.id === id) || {};
    return { id, name:player.name || id, connected:!!player.connected, count:counts[id] || 0 };
  }).sort((a, b) => (b.count - a.count) || a.name.localeCompare(b.name));
}

function contrabandoResolveCaptainFromVotes(gs, teamId) {
  const rows = contrabandoCaptainVoteRows(gs, teamId);
  const top = rows[0];
  if (!top || !top.count) return null;
  const tied = rows.filter(r => r.count === top.count).map(r => r.id);
  const current = gs.captains?.[teamId] || (gs.teams || []).find(t => t.id === teamId)?.captainId;
  if (current && tied.includes(current)) return current;
  return top.id;
}

function contrabandoSetCaptain(gs, teamId, playerId) {
  const team = (gs.teams || []).find(t => t.id === teamId);
  if (!team) throw makeFlowError('Equipo no valido.');
  const player = state.players.find(p => p.id === playerId);
  if (!player) throw makeFlowError('Jugador no encontrado.');
  if (player.team !== team.id || player.teamGameId !== 'contrabando' || !contrabandoTeamPlayerIds(team).includes(player.id)) {
    throw makeFlowError(`${player.name} no pertenece a ${team.name}.`);
  }
  gs.captains = gs.captains || {};
  gs.captains[team.id] = player.id;
  team.captainId = player.id;
  contrabandoLog(gs, `${player.name} lidera ${team.name}. Gestionara fichas y powerups.`, 'leader', 'leader');
  return { team:team.id, captainId:player.id, captainName:player.name };
}

function contrabandoAutoAssignCaptains(gs=contrabandoEnsure()) {
  if (![CONTRABANDO_STATUS.SETUP, CONTRABANDO_STATUS.TEAM_REVEAL, CONTRABANDO_STATUS.CAPTAINS, CONTRABANDO_STATUS.BRIEFING].includes(gs.status)) {
    throw makeFlowError('Solo puedes asignar capitanes antes de empezar la operacion.');
  }
  const assigned = [];
  (gs.teams || []).forEach(team => {
    const current = gs.captains?.[team.id] || team.captainId;
    if (current && contrabandoTeamPlayerIds(team).includes(current)) return;
    const candidates = state.players
      .filter(p => p.connected && p.team === team.id && p.teamGameId === 'contrabando')
      .sort((a,b) => (b.points || 0) - (a.points || 0) || String(a.name).localeCompare(String(b.name)));
    const pick = candidates[0];
    if (!pick) throw makeFlowError(`${team.name || team.id} no tiene jugadores conectados para elegir capitan.`);
    assigned.push(contrabandoSetCaptain(gs, team.id, pick.id));
  });
  contrabandoAssertCaptains(gs);
  return assigned;
}

function contrabandoTeamCaptainId(gs, teamId) {
  return gs?.captains?.[teamId] || (gs?.teams || []).find(t => t.id === teamId)?.captainId || null;
}

function contrabandoVoteCaptain(gs, voterId, candidateId) {
  if (![CONTRABANDO_STATUS.TEAM_REVEAL, CONTRABANDO_STATUS.CAPTAINS, CONTRABANDO_STATUS.BRIEFING].includes(gs.status)) {
    throw makeFlowError('La eleccion de lideres no esta abierta.');
  }
  contrabandoAssertTeams(gs);
  const voter = state.players.find(p => p.id === voterId);
  const candidate = state.players.find(p => p.id === candidateId);
  if (!voter) throw makeFlowError('Jugador no encontrado.');
  if (!candidate) throw makeFlowError('Candidato no encontrado.');
  const team = (gs.teams || []).find(t => t.id === voter.team);
  if (!team || voter.teamGameId !== 'contrabando') throw makeFlowError('No tienes banda de Contrabando.');
  const ids = contrabandoTeamPlayerIds(team);
  if (!ids.includes(voter.id) || !ids.includes(candidate.id)) throw makeFlowError('Solo puedes elegir a alguien de tu propia banda.');
  gs.captainVotes = gs.captainVotes || {};
  gs.captainVotes[team.id] = gs.captainVotes[team.id] || {};
  gs.captainVotes[team.id][voter.id] = candidate.id;
  const prev = contrabandoTeamCaptainId(gs, team.id);
  const resolved = contrabandoResolveCaptainFromVotes(gs, team.id);
  if (resolved) {
    gs.captains = gs.captains || {};
    gs.captains[team.id] = resolved;
    team.captainId = resolved;
    if (resolved !== prev) {
      const captainName = state.players.find(p => p.id === resolved)?.name || resolved;
      contrabandoLog(gs, `${team.name} elige lider: ${captainName}.`, 'leader', 'leader');
    }
  }
  return { team:team.id, voterId:voter.id, candidateId:candidate.id, captainId:resolved, rows:contrabandoCaptainVoteRows(gs, team.id) };
}

function contrabandoLog(gs, text, tone='neutral', sfx=null) {
  const entry = { ts:Date.now(), text, tone, sfx };
  gs.activity = [...(gs.activity || []), entry].slice(-16);
  gs.logs = [...(gs.logs || []), entry].slice(-120);
  if (sfx) gs.sfx = { id:sfx, ts:Date.now() };
}

function contrabandoPickMissionKind(round) {
  // La primera ronda siempre es normal para que entiendan el sistema
  if (round === 0) return CONTRABANDO_MISSION_KINDS[0];
  const pool = CONTRABANDO_MISSION_KINDS.flatMap(k => Array(k.weight).fill(k));
  return pool[Math.floor(Math.random() * pool.length)];
}

function contrabandoMissionBasePoints(kind) {
  const base = CONTRABANDO_SCORING.rankBase[0] || 120;
  return Math.round((base + (kind?.bonus || 0)) * (kind?.mult || 1));
}

function contrabandoBuildMission(gs, teamId, index, objective, kind) {
  const now = Date.now();
  const duration = kind?.timeWindow || Math.max(60000, Math.min(180000, Math.floor(CONTRABANDO_DURATION_MS / 4)));
  return {
    id:`mission_${teamId}_${index}_${kind?.id || 'normal'}`,
    teamId,
    title:kind?.name || 'ENTREGA ESTANDAR',
    description:kind?.desc || 'Trae la mercancia a la caja.',
    type:kind?.id || 'normal',
    difficulty:kind?.requiresItems || kind?.requiresPeople ? 'alta' : (kind?.mult > 1 ? 'media' : 'normal'),
    basePoints:contrabandoMissionBasePoints(kind),
    duration,
    modifiers:{
      multiplier:kind?.mult || 1,
      bonus:kind?.bonus || 0,
      requiresItems:kind?.requiresItems || 1,
      requiresPeople:kind?.requiresPeople || 1,
    },
    completedBy:[],
    startedAt:now,
    endsAt:kind?.timeWindow ? now + kind.timeWindow : null,
    item:objective?.itemsByTeam?.[teamId] || null,
    extraItem:objective?.extrasByTeam?.[teamId] || null,
    cancelled:false,
    skipped:false,
  };
}

function contrabandoAssignMissions(gs) {
  // Asigna la misión activa de cada equipo basándose en su objectives[index].kindByTeam
  gs.missionByTeam = gs.missionByTeam || {};
  gs.missionDeadline = gs.missionDeadline || {};
  gs.covertAgentByTeam = gs.covertAgentByTeam || {};
  gs.missions = Array.isArray(gs.missions) ? gs.missions : [];
  gs.currentMission = gs.currentMission || { byTeam:{} };
  (gs.teams || []).forEach(t => {
    const progress = gs.teamProgress?.[t.id];
    if (!progress) return;
    contrabandoEnsureObjective(gs, progress.index || 0);
    const objective = gs.objectives?.[progress.index];
    const kindId = objective?.kindByTeam?.[t.id] || 'normal';
    const kind = CONTRABANDO_MISSION_KINDS.find(k => k.id === kindId) || CONTRABANDO_MISSION_KINDS[0];
    const missionId = `mission_${t.id}_${progress.index || 0}_${kind.id}`;
    let mission = gs.missions.find(m => m.id === missionId);
    if (!mission) {
      mission = contrabandoBuildMission(gs, t.id, progress.index || 0, objective, kind);
      gs.missions.push(mission);
      contrabandoLog(gs, `Mision lanzada para ${t.name}: ${mission.title}.`, 'mission', kind.sfx);
    }
    gs.currentMission.byTeam[t.id] = mission.id;
    gs.missionByTeam[t.id] = { ...kind };
    if (mission.endsAt) {
      gs.missionDeadline[t.id] = mission.endsAt;
    } else {
      delete gs.missionDeadline[t.id];
    }
    if (kind.id === 'covert') {
      // elige un jugador aleatorio del equipo como agente encubierto
      const teamPlayers = state.players.filter(p => p.team === t.id && p.connected);
      const agent = teamPlayers[Math.floor(Math.random() * teamPlayers.length)];
      if (agent) gs.covertAgentByTeam[t.id] = agent.id;
    } else {
      delete gs.covertAgentByTeam[t.id];
    }
  });
}

function contrabandoEnsureObjective(gs, index) {
  if (!gs.objectives) gs.objectives = [];
  while (gs.objectives.length <= index) {
    const round = gs.objectives.length;
    const pool = shuffleArr(CONTRABANDO_ITEMS);
    const itemsByTeam = {};
    const extrasByTeam = {};
    const kindByTeam = {};
    (gs.teams || []).forEach((t, idx) => {
      const kind = contrabandoPickMissionKind(round);
      itemsByTeam[t.id] = pool[(round * Math.max(1, (gs.teams || []).length) + idx) % pool.length];
      kindByTeam[t.id] = kind.id;
      if (kind.requiresItems === 2) {
        extrasByTeam[t.id] = pool[(round * Math.max(1, (gs.teams || []).length) + idx + 1) % pool.length];
      }
    });
    gs.objectives.push({ round:round + 1, itemsByTeam, extrasByTeam, kindByTeam });
  }
}

function contrabandoRefreshItems(gs) {
  gs.itemsByTeam = {};
  gs.extrasByTeam = {};
  (gs.teams || []).forEach(t => {
    const progress = gs.teamProgress?.[t.id] || { index:0, done:false };
    if (gs.status === 'CONTRABANDO_END') return;
    progress.done = false;
    contrabandoEnsureObjective(gs, progress.index || 0);
    const objective = gs.objectives?.[progress.index];
    if (objective?.itemsByTeam?.[t.id]) gs.itemsByTeam[t.id] = objective.itemsByTeam[t.id];
    if (objective?.extrasByTeam?.[t.id]) gs.extrasByTeam[t.id] = objective.extrasByTeam[t.id];
  });
  gs.item = Object.values(gs.itemsByTeam || {})[0] || null;
}

function contrabandoAllTeamsDone(gs) {
  return gs.status === 'CONTRABANDO_END';
}

function contrabandoStartObjective(gs) {
  contrabandoAssertTeams(gs);
  contrabandoAssertCaptains(gs);
  if (![CONTRABANDO_STATUS.BRIEFING, CONTRABANDO_STATUS.ACTIVE, CONTRABANDO_STATUS.FINAL_RUSH].includes(gs.status)) {
    contrabandoSetStatus(gs, CONTRABANDO_STATUS.ACTIVE, { force:gs.status === CONTRABANDO_STATUS.SETUP });
  } else {
    contrabandoSetStatus(gs, CONTRABANDO_STATUS.ACTIVE);
  }
  contrabandoRefreshItems(gs);
  contrabandoAssignMissions(gs);
  gs.event = null;
  gs.activeEvent = null;
  if (!gs.totalEndsAt) gs.totalEndsAt = Date.now() + CONTRABANDO_DURATION_MS;
  gs.timerEnd = gs.totalEndsAt;
  gs.lastPulseAt = Date.now();
  contrabandoLog(gs, 'Operación en marcha. Mercancías repartidas. Que empiece el caos.', 'system', 'start');
  // Avisar de la primera misión de cada equipo
  (gs.teams || []).forEach(t => {
    const m = gs.missionByTeam?.[t.id];
    if (m && m.id !== 'normal') contrabandoLog(gs, `${t.name} recibe ${m.name}.`, m.id, m.sfx);
  });
}

function contrabandoNextObjective(gs) {
  (gs.teams || []).forEach(t => {
    const progress = gs.teamProgress?.[t.id];
    if (!progress || gs.status === 'CONTRABANDO_END') return;
    progress.index += 1;
    progress.done = false;
    progress.routeRejects = 0;
    progress.routeStartedAt = Date.now();
    contrabandoEnsureObjective(gs, progress.index);
  });
  contrabandoAssignMissions(gs);
  contrabandoStartObjective(gs);
}

function contrabandoFinish(gs) {
  if (![CONTRABANDO_STATUS.ACTIVE, CONTRABANDO_STATUS.EVENT, CONTRABANDO_STATUS.VALIDATION, CONTRABANDO_STATUS.FINAL_RUSH, CONTRABANDO_STATUS.RESULTS].includes(gs.status)) {
    throw makeFlowError('No se puede terminar Contrabando desde este estado.');
  }
  if (gs.status !== CONTRABANDO_STATUS.RESULTS) contrabandoSetStatus(gs, CONTRABANDO_STATUS.RESULTS, { force:gs.status === CONTRABANDO_STATUS.FINAL_RUSH });
  gs.timerEnd = null;
  gs.totalEndsAt = null;
  gs.endedAt = Date.now();
  gs.event = null;
  gs.activeEvent = null;
  contrabandoSyncPoints(gs);
  const sorted = [...(gs.teams || [])].sort((a,b)=>(gs.scores?.[b.id]||0)-(gs.scores?.[a.id]||0));
  const top = sorted[0];
  const tied = top && sorted.filter(t => (gs.scores?.[t.id] || 0) === (gs.scores?.[top.id] || 0));
  gs.winner = tied?.length > 1 ? { tie:true, teams:tied, name:'EMPATE' } : (top || null);
  gs.payoutApplied = true;
  contrabandoLog(gs, gs.winner?.tie ? 'Operación cerrada. Empate técnico.' : `Operación cerrada. Gana ${gs.winner?.name || 'sin ganador'}.`, 'win', 'victory');
  if (gs.sfx?.id === 'victory') gs.sfx = { id:'result', ts:gs.sfx.ts };
  snapshotResults();
}

function contrabandoTeamTotals(gs) {
  const totals = Object.fromEntries((gs.teams || []).map(t => [t.id, 0]));
  (gs.submissions || []).forEach(sub => {
    if (!sub?.valid || !sub.team) return;
    totals[sub.team] = (Number(totals[sub.team]) || 0) + (Number(sub.points) || 0);
  });
  return totals;
}

function contrabandoTeamPlayerIds(team) {
  return Array.isArray(team?.playerIds) ? team.playerIds : (team?.playerIds ? [team.playerIds] : []);
}

function contrabandoPlayersForTeam(gs, teamId) {
  const team = (gs.teams || []).find(t => t.id === teamId);
  const ids = new Set(contrabandoTeamPlayerIds(team));
  return state.players.filter(p => ids.has(p.id));
}

function contrabandoSyncPoints(gs) {
  const totals = contrabandoTeamTotals(gs);
  gs.scores = { ...totals };
  const snap = gs.pointsSnapshot || {};
  const teamByPlayerId = new Map();
  (gs.teams || []).forEach(t => contrabandoTeamPlayerIds(t).forEach(pid => teamByPlayerId.set(pid, t.id)));
  const recipients = state.players.filter(p => teamByPlayerId.has(p.id));
  recipients.forEach(p => {
    const teamId = teamByPlayerId.get(p.id);
    p.teamGameId = 'contrabando';
    p.points = (Number(snap[p.id]) || 0) + (Number(totals[teamId]) || 0);
  });
  return recipients.map(p => ({ id:p.id, name:p.name, team:teamByPlayerId.get(p.id), total:p.points || 0 }));
}

function contrabandoScoreDelivery(gs, team, progress, rank) {
  const now = Date.now();
  const base = CONTRABANDO_SCORING.rankBase[Math.max(0, rank - 1)] || CONTRABANDO_SCORING.rankBase.at(-1);
  const elapsedMs = Math.max(0, now - (progress.routeStartedAt || gs.totalEndsAt - CONTRABANDO_DURATION_MS || now));
  const speedBand = CONTRABANDO_SCORING.speed.find(b => elapsedMs <= b.ms);
  const speed = speedBand?.points || 0;
  const streak = Math.min(CONTRABANDO_SCORING.streakMax, (progress.streak || 0) * CONTRABANDO_SCORING.streakStep);
  const rejectionPenalty = Math.min(CONTRABANDO_SCORING.rejectionPenaltyMax, (progress.routeRejects || 0) * CONTRABANDO_SCORING.rejectionPenalty);
  const mission = gs.missionByTeam?.[team];
  let modifier = mission?.bonus || 0;
  const modifierLabels = [];
  if (mission?.bonus) modifierLabels.push(`${mission.id} +${mission.bonus}`);
  let multiplier = mission?.mult || 1;
  if (multiplier > 1) modifierLabels.push(`${mission.id} x${multiplier}`);
  // Token: duplicar próxima
  if (gs.doubleNextByTeam?.[team]) {
    multiplier *= 2;
    modifierLabels.push('ficha x2');
  }
  // Final rush
  if (gs.finalRush) {
    multiplier *= CONTRABANDO_FINAL_RUSH_MULT;
    modifierLabels.push('rush x1.5');
  }
  // Alerta máxima evento
  if (gs.event?.id === 'maxalert' && (!gs.event.endsAt || gs.event.endsAt > now)) {
    multiplier *= 2;
    modifierLabels.push('alerta x2');
  }
  // Misión prioritaria global
  if (gs.priorityMission && gs.priorityMission.endsAt > now) {
    multiplier *= 1.5;
    modifierLabels.push('prio x1.5');
  }
  const raw = base + speed + streak + modifier - rejectionPenalty;
  let points = Math.max(CONTRABANDO_SCORING.minimumAccepted, Math.round(raw * multiplier));
  let blocked = false;
  // Si algún rival activó blockRival contra mí, mi entrega no suma
  if (Object.entries(gs.blockedNextByTeam || {}).some(([by, target]) => target === team)) {
    blocked = true;
    points = 0;
    modifierLabels.push('BLOQUEADO');
  }
  return {
    base, rank, speed,
    speedLabel:speedBand?.label || null,
    streak, rejectionPenalty,
    modifier, modifierLabels, multiplier,
    elapsedMs, points, blocked,
    missionId: mission?.id || 'normal',
  };
}

function contrabandoValidateSubmission(team, accepted) {
  const gs = contrabandoEnsure();
  const teamInfo = (gs.teams || []).find(t => t.id === team);
  const progress = gs.teamProgress?.[team];
  if (!teamInfo || !progress) throw makeFlowError('Equipo no válido.');
  if (![CONTRABANDO_STATUS.ACTIVE, CONTRABANDO_STATUS.EVENT, CONTRABANDO_STATUS.VALIDATION, CONTRABANDO_STATUS.FINAL_RUSH].includes(gs.status)) throw makeFlowError('La operación no está en fase de validación.');
  progress.done = false;
  contrabandoEnsureObjective(gs, progress.index || 0);
  const missionId = gs.currentMission?.byTeam?.[team];
  const mission = (gs.missions || []).find(m => m.id === missionId);
  if (!mission || mission.cancelled || mission.skipped) throw makeFlowError('Ese equipo no tiene misión activa válida.');
  if (mission.completedBy?.includes(team)) throw makeFlowError('Esta misión ya fue validada para ese equipo.');
  if (progress.lastValidationAt && Date.now() - progress.lastValidationAt < 250) throw makeFlowError('Validacion duplicada bloqueada.');
  progress.lastValidationAt = Date.now();
  const target = gs.itemsByTeam?.[team] || gs.objectives?.[progress.index]?.itemsByTeam?.[team];
  if (!target) throw makeFlowError('Ese equipo no tiene mercancía activa.');
  const sub = {
    id:`cbval_${Date.now()}_${Math.random().toString(36).slice(2,7)}`,
    team,
    teamName:teamInfo.name,
    item:target,
    valid:!!accepted,
    at:Date.now(),
    points:0,
    rank:null,
    recipients:[],
    breakdown:null,
    missionId,
    applied:false,
  };
  gs.submissions = [...(gs.submissions || []), sub];
  gs.deliveries = [...(gs.deliveries || []), sub];
  if (!accepted) {
    progress.rejected = (progress.rejected || 0) + 1;
    progress.routeRejects = (progress.routeRejects || 0) + 1;
    progress.streak = 0;
    progress.lastResult = 'rejected';
    progress.lastPoints = 0;
    progress.lastBreakdown = { rejected:true, routeRejects:progress.routeRejects };
    contrabandoLog(gs, `${teamInfo.name}: ${target.objeto} RECHAZADO.`, 'rejected', 'reject');
    return sub;
  }
  const stageKey = String(progress.index);
  if (!gs.stageCompletions) gs.stageCompletions = {};
  if (!gs.stageCompletions[stageKey]) gs.stageCompletions[stageKey] = [];
  const rank = gs.stageCompletions[stageKey].includes(team) ? gs.stageCompletions[stageKey].indexOf(team) + 1 : gs.stageCompletions[stageKey].length + 1;
  const breakdown = contrabandoScoreDelivery(gs, team, progress, rank);
  const points = breakdown.points;
  sub.rank = rank;
  sub.points = points;
  sub.breakdown = breakdown;
  sub.applied = points > 0;
  mission.completedBy = [...new Set([...(mission.completedBy || []), team])];
  mission.completedAt = Date.now();
  if (!gs.stageCompletions[stageKey].includes(team)) gs.stageCompletions[stageKey].push(team);
  sub.recipients = contrabandoSyncPoints(gs).filter(p => p.team === team);
  progress.accepted = (progress.accepted || 0) + 1;
  progress.streak = (progress.streak || 0) + 1;
  progress.routeRejects = 0;
  progress.lastResult = 'accepted';
  progress.lastPoints = points;
  progress.lastBreakdown = breakdown;
  progress.index += 1;
  progress.routeStartedAt = Date.now();
  progress.done = false;
  contrabandoEnsureObjective(gs, progress.index);
  // Consumir tokens efímeros
  if (gs.doubleNextByTeam?.[team]) delete gs.doubleNextByTeam[team];
  if (gs.revealedNextByTeam?.[team]) delete gs.revealedNextByTeam[team];
  // Si yo era el bloqueado, limpiar bloqueo (un único uso)
  Object.entries(gs.blockedNextByTeam || {}).forEach(([by, target]) => {
    if (target === team) delete gs.blockedNextByTeam[by];
  });
  // Recompensar fichas: cada N entregas válidas → +1
  if (progress.accepted % CONTRABANDO_TOKEN_REWARD_EVERY === 0) {
    gs.tokens[team] = (gs.tokens[team] || 0) + 1;
    contrabandoLog(gs, `${teamInfo.name} gana 1 ficha por racha.`, 'token', 'token');
  }
  // Reasignar misión nueva para este equipo
  contrabandoAssignMissions(gs);
  // Check cambio de líder
  contrabandoLeaderCheck(gs);
  const detail = [
    `base ${breakdown.base}`,
    breakdown.speed ? `vel +${breakdown.speed}` : null,
    breakdown.streak ? `racha +${breakdown.streak}` : null,
    breakdown.modifier ? `mod +${breakdown.modifier}` : null,
    breakdown.rejectionPenalty ? `rech -${breakdown.rejectionPenalty}` : null,
    breakdown.multiplier > 1 ? `x${breakdown.multiplier}` : null,
    breakdown.blocked ? 'BLOQUEADO' : null,
  ].filter(Boolean).join(' · ');
  const sfx = breakdown.blocked ? 'blocked' : (points >= 200 ? 'megadeliver' : 'deliver');
  contrabandoLog(gs, `✓ ${teamInfo.name}: ${target.objeto} +${points} (${detail})`, 'accepted', sfx);
  contrabandoRefreshItems(gs);
  return sub;
}

function contrabandoLeaderCheck(gs) {
  const sorted = [...(gs.teams || [])].sort((a,b)=>(gs.scores?.[b.id]||0)-(gs.scores?.[a.id]||0));
  const top = sorted[0];
  if (!top) return;
  const tied = sorted[1] && (gs.scores[top.id] === gs.scores[sorted[1].id]);
  if (tied) {
    if (gs.leaderId !== '__tie__') {
      gs.leaderId = '__tie__';
      gs.leaderHistory = [...(gs.leaderHistory || []), { ts:Date.now(), label:'EMPATE TÉCNICO' }].slice(-10);
      contrabandoLog(gs, 'EMPATE TÉCNICO.', 'leader', 'leadertie');
    }
    return;
  }
  if (gs.leaderId !== top.id) {
    const prev = gs.leaderId;
    gs.leaderId = top.id;
    const label = prev && prev !== '__tie__' ? `${top.name.toUpperCase()} TOMA EL LIDERATO` : `${top.name.toUpperCase()} AL FRENTE`;
    gs.leaderHistory = [...(gs.leaderHistory || []), { ts:Date.now(), label, team:top.id }].slice(-10);
    contrabandoLog(gs, label, 'leader', 'leader');
  }
}

function contrabandoNextSafeAction(gs=state.gameState) {
  if (!gs || gs.type !== 'contrabando') return { action:'none', label:'Sin Contrabando activo' };
  contrabandoNormalizeState(gs);
  const labels = {
    [CONTRABANDO_STATUS.SETUP]: { action:'reveal_teams', label:'Revelar equipos' },
    [CONTRABANDO_STATUS.TEAM_REVEAL]: { action:'captains', label:'Elegir lideres' },
    [CONTRABANDO_STATUS.CAPTAINS]: { action:'briefing', label:'Confirmar lideres e iniciar briefing' },
    [CONTRABANDO_STATUS.BRIEFING]: { action:'start_active', label:'Empezar partida' },
    [CONTRABANDO_STATUS.ACTIVE]: { action:'validation', label:'Abrir validacion' },
    [CONTRABANDO_STATUS.EVENT]: { action:'validation', label:'Validar durante evento' },
    [CONTRABANDO_STATUS.VALIDATION]: { action:'resume_active', label:'Continuar partida' },
    [CONTRABANDO_STATUS.FINAL_RUSH]: { action:'validation', label:'Validar final rush' },
    [CONTRABANDO_STATUS.RESULTS]: { action:'winner', label:'Mostrar ganador' },
    [CONTRABANDO_STATUS.WINNER]: { action:'end', label:'Cerrar Contrabando' },
    [CONTRABANDO_STATUS.END]: { action:'hub', label:'Volver al hub' },
  };
  if ([CONTRABANDO_STATUS.ACTIVE, CONTRABANDO_STATUS.EVENT, CONTRABANDO_STATUS.VALIDATION, CONTRABANDO_STATUS.FINAL_RUSH].includes(gs.status) && gs.totalEndsAt && Date.now() >= gs.totalEndsAt) {
    return { action:'results', label:'Mostrar resultados' };
  }
  return labels[gs.status] || { action:'none', label:'Estado no reconocido' };
}

function contrabandoRunSafeAction() {
  const gs = contrabandoEnsure();
  const action = contrabandoNextSafeAction(gs).action;
  if (action === 'reveal_teams') {
    contrabandoAssertTeams(gs);
    contrabandoSetStatus(gs, CONTRABANDO_STATUS.TEAM_REVEAL);
    contrabandoLog(gs, 'Equipos revelados.', 'system', 'ready');
  } else if (action === 'captains') {
    contrabandoAssertTeams(gs);
    contrabandoSetStatus(gs, CONTRABANDO_STATUS.CAPTAINS);
    contrabandoLog(gs, 'Fase de lideres abierta. Cada banda elige quien gestiona fichas y powerups.', 'leader', 'ready');
  } else if (action === 'briefing') {
    contrabandoAssertCaptains(gs);
    contrabandoSetStatus(gs, CONTRABANDO_STATUS.BRIEFING, { endsAt:Date.now() + CONTRABANDO_BRIEFING_MS });
    gs.prepEndsAt = Date.now() + CONTRABANDO_BRIEFING_MS;
    gs.timerEnd = gs.prepEndsAt;
    contrabandoLog(gs, 'Briefing iniciado.', 'system', 'mission');
  } else if (action === 'start_active') {
    contrabandoStartObjective(gs);
  } else if (action === 'validation') {
    contrabandoSetStatus(gs, CONTRABANDO_STATUS.VALIDATION, { force:gs.status === CONTRABANDO_STATUS.EVENT || gs.status === CONTRABANDO_STATUS.FINAL_RUSH });
    contrabandoLog(gs, 'Validacion abierta por admin.', 'validation', null);
  } else if (action === 'resume_active') {
    contrabandoSetStatus(gs, gs.finalRush ? CONTRABANDO_STATUS.FINAL_RUSH : CONTRABANDO_STATUS.ACTIVE);
    contrabandoLog(gs, 'Partida reanudada.', 'system', null);
  } else if (action === 'results') {
    contrabandoFinish(gs);
  } else if (action === 'winner') {
    if (!gs.winner) throw makeFlowError('No hay ganador calculado.');
    contrabandoSetStatus(gs, CONTRABANDO_STATUS.WINNER);
    contrabandoLog(gs, gs.winner?.tie ? 'Ganador: empate.' : `Ganador: ${gs.winner?.name}.`, 'win', 'victory');
  } else if (action === 'end') {
    contrabandoSetStatus(gs, CONTRABANDO_STATUS.END);
    contrabandoLog(gs, 'Contrabando cerrado.', 'system', null);
  } else if (action === 'hub') {
    setPhase('HUB', { force:true });
    state.activeGame = null;
    state.gameState = {};
    state.contrabandoGame = null;
  } else {
    throw makeFlowError('No hay acción segura disponible.');
  }
  contrabandoSyncAlias(state.gameState);
  return safeGameState();
}

function contrabandoTriggerEvent(kind) {
  const gs = contrabandoEnsure();
  if (![CONTRABANDO_STATUS.ACTIVE, CONTRABANDO_STATUS.FINAL_RUSH].includes(gs.status)) throw makeFlowError('Solo puedes activar eventos durante la partida.');
  const pickable = kind ? CONTRABANDO_EVENTS.find(e => e.id === kind) : CONTRABANDO_EVENTS[Math.floor(Math.random() * CONTRABANDO_EVENTS.length)];
  if (!pickable) throw makeFlowError('Evento no válido');
  const event = {
    id:pickable.id,
    name:pickable.name,
    description:pickable.desc || pickable.description || '',
    desc:pickable.desc || pickable.description || '',
    effect:pickable.id,
    duration:pickable.duration || 8000,
    startedAt:Date.now(),
    endsAt:Date.now() + (pickable.duration || 8000),
    active:true,
    intensity:pickable.intensity,
    sfx:pickable.sfx,
  };
  gs.event = event;
  gs.activeEvent = event;
  contrabandoSetStatus(gs, CONTRABANDO_STATUS.EVENT);
  contrabandoLog(gs, `${event.name}: ${event.description}`, event.id, event.sfx);
  if (event.id === 'blackmarket') {
    gs.marketWindowEndsAt = event.endsAt;
  } else if (event.id === 'priority') {
    const pool = shuffleArr(CONTRABANDO_ITEMS);
    gs.priorityMission = {
      item: pool[0],
      mult: 3,
      endsAt: event.endsAt,
      claimedBy: null,
    };
  }
  return event;
}

function contrabandoEnsurePlayerTeam(gs, player) {
  if (player.team && (gs.teams || []).some(t => t.id === player.team)) return player.team;
  const counts = Object.fromEntries((gs.teams || []).map(t => [t.id, 0]));
  state.players.forEach(p => {
    if (counts[p.team] != null) counts[p.team]++;
  });
  const target = [...(gs.teams || [])].sort((a,b)=>(counts[a.id]||0)-(counts[b.id]||0))[0];
  if (!target) return null;
  player.team = target.id;
  player.teamGameId = 'contrabando';
  return target.id;
}

// ── MERCADO NEGRO: gastar fichas ────────────────────────────
function contrabandoSpendToken(team, actionId, extra={}) {
  const gs = contrabandoEnsure();
  const teamInfo = (gs.teams || []).find(t => t.id === team);
  if (!teamInfo) throw makeFlowError('Equipo no válido.');
  if (![CONTRABANDO_STATUS.ACTIVE, CONTRABANDO_STATUS.EVENT, CONTRABANDO_STATUS.FINAL_RUSH].includes(gs.status)) throw makeFlowError('Operación inactiva.');
  const action = CONTRABANDO_MARKET_ACTIONS.find(a => a.id === actionId);
  if (!action) throw makeFlowError('Acción no válida.');
  // Mercado negro abierto → mitad de coste
  const discount = gs.marketWindowEndsAt && gs.marketWindowEndsAt > Date.now();
  const cost = Math.max(1, discount ? Math.ceil(action.cost / 2) : action.cost);
  const have = gs.tokens?.[team] || 0;
  if (have < cost) throw makeFlowError(`Faltan fichas. Necesitas ${cost}, tienes ${have}.`);
  gs.tokens[team] = have - cost;
  let resolved = { action:action.id, team, cost, ts:Date.now() };
  if (action.id === 'hint') {
    const item = gs.itemsByTeam?.[team];
    resolved.hint = item ? `Empieza por "${(item.objeto||'').charAt(0).toUpperCase()}" · ${item.emoji||''}` : 'Sin pista disponible';
    contrabandoLog(gs, `${teamInfo.name} compra PISTA: ${resolved.hint}`, 'market', 'market');
  } else if (action.id === 'doubleNext') {
    gs.doubleNextByTeam[team] = true;
    contrabandoLog(gs, `${teamInfo.name} duplicará su próxima entrega.`, 'market', 'market');
  } else if (action.id === 'blockRival') {
    const target = extra.target || (gs.teams || []).find(t => t.id !== team)?.id;
    if (!target) throw makeFlowError('No hay rival.');
    gs.blockedNextByTeam[team] = target;
    const targetInfo = (gs.teams || []).find(t => t.id === target);
    contrabandoLog(gs, `${teamInfo.name} BLOQUEA la próxima entrega de ${targetInfo?.name || target}.`, 'market', 'block');
    resolved.target = target;
  } else if (action.id === 'revealNext') {
    contrabandoEnsureObjective(gs, (gs.teamProgress?.[team]?.index || 0) + 1);
    const next = gs.objectives?.[(gs.teamProgress?.[team]?.index || 0) + 1]?.itemsByTeam?.[team];
    gs.revealedNextByTeam[team] = true;
    resolved.nextItem = next || null;
    contrabandoLog(gs, `${teamInfo.name} revela su siguiente mercancía.`, 'market', 'market');
  } else if (action.id === 'shield') {
    gs.shieldByTeam[team] = true;
    contrabandoLog(gs, `${teamInfo.name} activa ESCUDO.`, 'market', 'shield');
  }
  return resolved;
}

// ── MOTOR DE RITMO: tick cada segundo ───────────────────────
function contrabandoTick() {
  const gs = state.gameState;
  if (!gs || gs.type !== 'contrabando') return false;
  contrabandoNormalizeState(gs);
  if (![CONTRABANDO_STATUS.ACTIVE, CONTRABANDO_STATUS.EVENT, CONTRABANDO_STATUS.VALIDATION, CONTRABANDO_STATUS.FINAL_RUSH].includes(gs.status)) return false;
  let changed = false;
  const now = Date.now();
  // Cierre por tiempo
  if (gs.totalEndsAt && now >= gs.totalEndsAt) {
    contrabandoFinish(gs);
    return true;
  }
  // Activar final rush
  if (!gs.finalRush && gs.totalEndsAt && (gs.totalEndsAt - now) <= CONTRABANDO_FINAL_RUSH_MS) {
    gs.finalRush = true;
    if (gs.status !== CONTRABANDO_STATUS.EVENT) contrabandoSetStatus(gs, CONTRABANDO_STATUS.FINAL_RUSH);
    contrabandoLog(gs, '⚡ MULTIPLICADOR FINAL ACTIVADO · TODO VALE x1.5', 'rush', 'finalrush');
    changed = true;
  }
  // Eventos auto-cierre
  if (gs.event && gs.event.endsAt && now >= gs.event.endsAt) {
    contrabandoLog(gs, `${gs.event.name} finalizado.`, 'system', null);
    gs.event.active = false;
    gs.event = null;
    gs.activeEvent = null;
    contrabandoSetStatus(gs, gs.finalRush ? CONTRABANDO_STATUS.FINAL_RUSH : CONTRABANDO_STATUS.ACTIVE, { force:true });
    changed = true;
  }
  if (gs.marketWindowEndsAt && now >= gs.marketWindowEndsAt) {
    gs.marketWindowEndsAt = null;
    contrabandoLog(gs, 'Ventana del mercado negro cerrada.', 'market', null);
    changed = true;
  }
  if (gs.priorityMission && now >= gs.priorityMission.endsAt) {
    if (!gs.priorityMission.claimedBy) contrabandoLog(gs, 'Envío prioritario expiró sin reclamar.', 'priority', null);
    gs.priorityMission = null;
    changed = true;
  }
  // Misiones con ventana (urgent)
  (gs.teams || []).forEach(t => {
    const dl = gs.missionDeadline?.[t.id];
    if (dl && now >= dl) {
      const m = gs.missionByTeam?.[t.id];
      if (m && m.id === 'urgent') {
        contrabandoLog(gs, `${t.name} pierde el ENVÍO URGENTE.`, 'urgent', 'fail');
        // degradar a normal
        gs.missionByTeam[t.id] = { ...CONTRABANDO_MISSION_KINDS[0] };
        delete gs.missionDeadline[t.id];
        changed = true;
      }
    }
  });
  // Pulso informativo; los eventos solo los dispara el admin.
  if (now - (gs.lastPulseAt || 0) >= CONTRABANDO_PULSE_MS) {
    gs.lastPulseAt = now;
    const roll = Math.random();
    if (roll < 0.22) {
      // Anuncio de tensión / motivación
      const msgs = [
        '📡 Movimiento detectado en las rutas.',
        '🔍 Inspectores rondando el perímetro.',
        '💰 Compradores impacientes.',
        '🚛 Convoy en aproximación.',
        '⚠️ Tensión creciente.',
      ];
      contrabandoLog(gs, msgs[Math.floor(Math.random() * msgs.length)], 'pulse', 'tick');
      changed = true;
    }
  }
  return changed;
}

// Devuelve el rol encubierto privado del jugador
function contrabandoCovertRoleFor(gs, playerId) {
  const result = {};
  Object.entries(gs.covertAgentByTeam || {}).forEach(([team, agentId]) => {
    if (agentId === playerId) result[team] = true;
  });
  return result;
}


// ── PLANO SECUENCIA ────────────────────────────────────────
let planoAutoTimer = null;
const PLANO_PREP_MS = 20000;
const PLANO_CAPTURE_SECONDS = [5, 10, 15, 20, 25, 30];

function planoClearTimer() {
  if (planoAutoTimer) clearTimeout(planoAutoTimer);
  planoAutoTimer = null;
}

function planoCameraLive() {
  const cam = state.planoMedia?.camera || {};
  const frame = state.planoMedia?.frame;
  return !!frame?.data && !!cam.connected && Date.now() - (cam.lastSeenAt || frame.ts || 0) < 5000;
}

function planoEnsureMedia() {
  state.planoMedia = state.planoMedia || {};
  state.planoMedia.photos = state.planoMedia.photos || [];
  state.planoMedia.camera = state.planoMedia.camera || { connected:false, lastSeenAt:null, manualOverride:false };
  return state.planoMedia;
}

function planoIsImageDataUrl(data) {
  return /^data:image\/(?:jpeg|jpg|png|webp|heic|heif);base64,/i.test(String(data || ''));
}

function planoSetPhase(gs, phase, durationMs = 0) {
  planoClearTimer();
  gs.phase = phase;
  gs.phaseStartedAt = Date.now();
  gs.timerEnd = durationMs ? Date.now() + durationMs : null;
  if (phase === PLANO_STATUS.PREPARATION) {
    planoAutoTimer = setTimeout(() => {
      if (state.gameState?.type === 'plano' && state.gameState.phase === PLANO_STATUS.PREPARATION) {
        planoStartTake(state.gameState);
        pushState();
      }
    }, durationMs || PLANO_PREP_MS);
  } else if (phase === PLANO_STATUS.LIVE) {
    planoAutoTimer = setTimeout(() => {
      if (state.gameState?.type === 'plano' && state.gameState.phase === PLANO_STATUS.LIVE) {
        planoSetPhase(state.gameState, PLANO_STATUS.REVIEW);
        pushState();
      }
    }, durationMs || ((gs.scene?.tiempo || 30) * 1000));
  }
}

function planoStartTake(gs) {
  if (!planoCameraLive() && !state.planoMedia?.camera?.manualOverride) {
    throw makeFlowError('No hay camara real conectada en /camera. Conecta un movil camara o activa override manual.');
  }
  const seconds = Math.min(30, Math.max(20, Number(gs.scene?.tiempo) || 30));
  gs.captures = [];
  planoSetPhase(gs, PLANO_STATUS.LIVE, seconds * 1000);
}

function planoCapturePhoto(label = 'FOTO') {
  const gs = state.gameState;
  const frame = state.planoMedia?.frame;
  if (!gs || gs.type !== 'plano' || !frame?.data) return null;
  const photo = {
    id:`plano_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    gameId:gs.gameId,
    roundId:gs.roundId,
    teamId:gs.currentTeam,
    team:gs.currentTeam,
    teamName:gs.teams?.find(t => t.id === gs.currentTeam)?.name || gs.currentTeam,
    sceneId:gs.scene?.id || '',
    label,
    data:frame.data,
    ts:Date.now(),
  };
  state.planoMedia.photos = state.planoMedia.photos || [];
  state.planoMedia.photos.push(photo);
  if (state.planoMedia.photos.length > 80) state.planoMedia.photos.splice(0, state.planoMedia.photos.length - 80);
  gs.captures = gs.captures || [];
  gs.captures.push(photo);
  gs.bestPhoto = photo;
  sendToRole('tv', { type:'plano_photo', photo });
  return photo;
}

function planoNextPhase() {
  const gs = state.gameState;
  if (!gs || gs.type !== 'plano') return;
  if (!gs.phase || gs.phase === PLANO_STATUS.SETUP) return planoSetPhase(gs, PLANO_STATUS.CAMERA);
  if (gs.phase === PLANO_STATUS.CAMERA) return planoSetPhase(gs, PLANO_STATUS.TEAM_REVEAL);
  if (gs.phase === PLANO_STATUS.TEAM_REVEAL) return planoSetPhase(gs, PLANO_STATUS.REFERENCE);
  if (gs.phase === PLANO_STATUS.REFERENCE) return planoSetPhase(gs, PLANO_STATUS.PREPARATION, PLANO_PREP_MS);
  if (gs.phase === PLANO_STATUS.PREPARATION) return planoStartTake(gs);
  if (gs.phase === PLANO_STATUS.LIVE) return planoSetPhase(gs, PLANO_STATUS.REVIEW);
  if (gs.phase === PLANO_STATUS.REVIEW) return planoSetPhase(gs, PLANO_STATUS.JUDGING);
  if (gs.phase === PLANO_STATUS.JUDGING) {
    const scoreKey = `${gs.roundId}:${gs.currentTeam}`;
    if (!gs.scoredRounds?.[scoreKey]) throw makeFlowError('Falta puntuacion de jueces o fallback admin.');
    return planoSetPhase(gs, PLANO_STATUS.RESULTS);
  }
  if (gs.phase === PLANO_STATUS.RESULTS) {
    const idx = (gs.teamIdx || 0) + 1;
    if (idx < (gs.teamOrder || []).length) {
      gs.teamIdx = idx;
      gs.currentTeam = gs.teamOrder[idx];
      gs.roundId = `plano_round_${Date.now()}_${gs.currentTeam}`;
      gs.captures = [];
      gs.bestPhoto = null;
      return planoSetPhase(gs, PLANO_STATUS.REFERENCE);
    }
    return planoFinish(gs);
  }
  if (gs.phase === PLANO_STATUS.END) {
    markGamePlayed(gameByIdOrName('plano'));
    state.phase = 'HUB';
    state.activeGame = null;
    state.gameState = {};
  }
}

function planoAfterScore(team) {
  const gs = state.gameState;
  if (!gs || gs.type !== 'plano') return;
  gs.lastScoredTeam = team;
  planoSetPhase(gs, PLANO_STATUS.RESULTS);
}

function planoApplyScore(team, judgeScores, total) {
  const gs = state.gameState;
  if (!gs || gs.type !== 'plano') throw makeFlowError('No hay plano activo.');
  if (!team || !gs.teamOrder?.includes(team)) throw makeFlowError('Equipo no valido.');
  gs.scoredRounds = gs.scoredRounds || {};
  const scoreKey = `${gs.roundId}:${team}`;
  if (gs.scoredRounds[scoreKey]) throw makeFlowError('Esta ronda ya tiene puntuacion aplicada.');
  const pts = Math.max(0, Math.min(30, Number(total) || 0));
  gs.scores = gs.scores || {};
  gs.judges = gs.judges || {};
  gs.scores[team] = (gs.scores[team] || 0) + pts;
  gs.judges[team] = (judgeScores || []).slice(0, 3);
  gs.scoredRounds[scoreKey] = { pts, at:Date.now(), roundId:gs.roundId };
  state.players.filter(p => p.connected && p.team === team && p.teamGameId === 'plano').forEach(p => { p.points = (p.points || 0) + pts; });
  planoAfterScore(team);
}

function planoFinish(gs) {
  const scores = gs.scores || {};
  const ranked = (gs.teams || []).slice().sort((a, b) => (scores[b.id] || 0) - (scores[a.id] || 0));
  const top = ranked[0];
  const tie = top && ranked[1] && (scores[top.id] || 0) === (scores[ranked[1].id] || 0);
  gs.winner = top ? { id:top.id, name:top.name || top.id, score:scores[top.id] || 0, tie:!!tie } : null;
  planoSetPhase(gs, PLANO_STATUS.END);
}

function startPlano() {
  const connected = state.players.filter(p => p.connected);
  if (connected.length < 2) return;
  assignTeamsForGame('plano');
  const snap = state.gameState.pointsSnapshot || {};
  const scene = PLANO_SCENES[Math.floor(Math.random() * PLANO_SCENES.length)];
  // Assign director per team
  const directors = {};
  const teamGroups = {};
  connected.forEach(p => {
    if (!teamGroups[p.team]) teamGroups[p.team] = [];
    teamGroups[p.team].push(p);
  });
  Object.entries(teamGroups).forEach(([team, players]) => {
    const dir = players[Math.floor(Math.random() * players.length)];
    directors[team] = dir.id;
  });
  const teams = Object.keys(teamGroups);
  const judgePool = connected.slice().sort(() => Math.random() - 0.5);
  const judgeIds = judgePool.slice(0, Math.min(3, judgePool.length)).map(p => p.id);
  const teamMeta = teams.map(team => ({
    id:team,
    name:(CONTRABANDO_TEAM_NAMES[team] || team),
    players:teamGroups[team].map(p => ({ id:p.id, name:p.name })),
    directorId:directors[team],
  }));
  const previousMedia = planoEnsureMedia();
  state.planoMedia = {
    frame:previousMedia.frame || null,
    photos:[],
    camera:{
      connected:!!previousMedia.camera?.connected,
      lastSeenAt:previousMedia.camera?.lastSeenAt || null,
      socketId:previousMedia.camera?.socketId || null,
      manualOverride:!!previousMedia.camera?.manualOverride,
    },
  };
  state.gameState = {
    type:'plano',
    phase:PLANO_STATUS.CAMERA,
    gameId:`plano_${Date.now()}`,
    roundId:`plano_round_${Date.now()}_${teams[0]}`,
    scene, directors,
    reference:scene,
    currentTeam: teams[0],
    teamOrder: teams,
    teamIdx: 0,
    timerEnd: null,
    scores: {},
    judges: {},
    judgeIds,
    judgeVotes: {},
    scoredRounds: {},
    captures: [],
    bestPhoto: null,
    teams: teamMeta,
    pointsSnapshot: snap,
  };
  // Send role to each player
  connected.forEach(p => {
    const isDirector = directors[p.team] === p.id;
    sendToPlayer(p.id, { type:'game_private', data:{ type:'plano', scene, isDirector, isJudge:judgeIds.includes(p.id), myTeam:p.team, currentTeam:teams[0], phase:PLANO_STATUS.CAMERA } });
  });
}

// ── ÚLTIMO EXAMEN ──────────────────────────────────────────
// Estado: EXAMEN_SETUP -> EXAMEN_TEAM_REVEAL -> EXAMEN_INTRO -> EXAMEN_ACTIVE
//         (loop: question / steal / pass) -> EXAMEN_RESULTS -> EXAMEN_END
const EXAMEN_STATUSES = ['EXAMEN_SETUP','EXAMEN_TEAM_REVEAL','EXAMEN_INTRO','EXAMEN_ACTIVE','EXAMEN_RESULTS','EXAMEN_END'];

function examenTeamLabel(team) {
  const labels = { rojo:'EQUIPO ROJO', azul:'EQUIPO AZUL', amarillo:'EQUIPO AMARILLO', verde:'EQUIPO VERDE' };
  return labels[team] || `EQUIPO ${String(team||'').toUpperCase()}`;
}

function examenCurrentBank(gs, team) {
  return Array.isArray(gs.banks?.[team]) ? gs.banks[team] : [];
}

function examenFindNextQuestion(gs, team) {
  const bank = examenCurrentBank(gs, team);
  const progress = gs.progress?.[team] || { idx:0, answered:[], passed:[], wrong:[] };
  // Prefer next slot not answered. If pointer exceeded, loop through pending (passed/wrong).
  for (let i = progress.idx; i < bank.length; i++) {
    const q = bank[i];
    if (!progress.answered.includes(q.id) && !progress.wrong.includes(q.id)) return { q, idx:i };
  }
  // After first pass, retry passed ones
  for (let i = 0; i < bank.length; i++) {
    const q = bank[i];
    if (progress.passed.includes(q.id) && !progress.answered.includes(q.id) && !progress.wrong.includes(q.id)) return { q, idx:i };
  }
  return null;
}

function examenPublicQuestion(q, opts={}) {
  if (!q) return null;
  return {
    id:q.id,
    team:q.team,
    letter:q.letter,
    subject:q.subject,
    difficulty:q.difficulty,
    question:q.question,
    points:q.points,
    answer: opts.revealAnswer ? q.answer : null,
  };
}

function examenRoscoLetters(gs, team) {
  const bank = examenCurrentBank(gs, team);
  const progress = gs.progress?.[team] || {};
  return bank.map(q => ({
    id:q.id,
    letter:q.letter,
    state: progress.answered?.includes(q.id) ? 'answered'
         : progress.wrong?.includes(q.id) ? 'wrong'
         : progress.passed?.includes(q.id) ? 'passed'
         : (gs.currentQuestion?.id === q.id) ? 'active' : 'pending',
  }));
}

function examenOtherTeam(gs, team) {
  return (gs.teamOrder || []).find(t => t !== team) || null;
}

function examenAssignTeams() {
  // Solo 2 equipos para Último Examen (rojo + azul).
  const connected = connectedPlayers().slice().sort((a,b) => (a.joinedAt||0) - (b.joinedAt||0));
  if (connected.length < 4) throw makeFlowError('Último Examen necesita al menos 4 jugadores conectados.');
  const teams = ['rojo','azul'];
  connected.forEach((p, idx) => { p.team = teams[idx % 2]; p.teamGameId = 'examen'; });
  state.players.filter(p => !p.connected).forEach(p => { p.team = null; p.teamGameId = null; });
  return teams;
}

function examenShuffleBank(bank, seed) {
  const arr = bank.slice();
  let h = hashSeed(seed);
  for (let i = arr.length - 1; i > 0; i--) {
    h = (h * 1664525 + 1013904223) >>> 0;
    const j = h % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function startExamen() {
  const teams = examenAssignTeams();
  const snap = {};
  state.players.forEach(p => { snap[p.id] = p.points || 0; });
  const gameId = `examen-${Date.now()}`;
  const banks = {
    [teams[0]]: examenShuffleBank(EXAMEN_BANK.A, `${gameId}:A`).slice(0, 25),
    [teams[1]]: examenShuffleBank(EXAMEN_BANK.B, `${gameId}:B`).slice(0, 25),
  };
  state.gameState = {
    type:'examen',
    gameId,
    status:'EXAMEN_SETUP',
    teamOrder: teams,
    teamLabels: { [teams[0]]:examenTeamLabel(teams[0]), [teams[1]]:examenTeamLabel(teams[1]) },
    banks,
    progress: {
      [teams[0]]: { idx:0, answered:[], passed:[], wrong:[], stolen:[] },
      [teams[1]]: { idx:0, answered:[], passed:[], wrong:[], stolen:[] },
    },
    teamScores: { [teams[0]]:0, [teams[1]]:0 },
    currentTeam: teams[0],
    currentQuestion: null,
    currentAnswererId: null,
    lastAnswerer: { [teams[0]]:null, [teams[1]]:null },
    steal: null,
    scoreEvents: [],
    payoutIds: [],
    pointsApplied: false,
    winner: null,
    pointsSnapshot: snap,
    log: [`Equipos formados: ${teams.join(' vs ')}`],
  };
  examenBroadcastPrivate();
}

function examenLog(gs, msg) {
  gs.log = gs.log || [];
  gs.log.push(msg);
  if (gs.log.length > 30) gs.log = gs.log.slice(-30);
}

function examenSetStatus(gs, status) {
  if (!EXAMEN_STATUSES.includes(status)) throw makeFlowError(`Examen status inválido: ${status}`);
  gs.status = status;
  examenLog(gs, `→ ${status}`);
}

function examenEnsure() {
  const gs = state.gameState;
  if (gs?.type !== 'examen') throw makeFlowError('No hay Último Examen activo.');
  return gs;
}

function examenLaunchNextQuestion(gs) {
  const team = gs.currentTeam;
  const next = examenFindNextQuestion(gs, team);
  if (!next) {
    // Equipo terminó su rosco → bonus por completar y posible fin
    const progress = gs.progress[team];
    if (!progress.bonusApplied && progress.answered.length === examenCurrentBank(gs, team).length) {
      progress.bonusApplied = true;
      state.players.filter(p => p.team === team && p.connected).forEach(p => { p.points = (p.points||0) + 100; });
      gs.scoreEvents.push({ team, delta:100, reason:'Rosco completo', perPlayer:true });
      examenLog(gs, `${team}: rosco completo (+100 a cada miembro)`);
    }
    // Cambiar a otro equipo si todavía tiene preguntas
    const other = examenOtherTeam(gs, team);
    const otherNext = other ? examenFindNextQuestion(gs, other) : null;
    if (otherNext) {
      gs.currentTeam = other;
      return examenLaunchNextQuestion(gs);
    }
    // Ambos terminados → fin
    examenFinish(gs);
    return null;
  }
  gs.currentQuestion = next.q;
  gs.currentAnswererId = null;
  gs.steal = null;
  examenLog(gs, `${team}: pregunta ${next.q.letter} (${next.q.subject})`);
  return next.q;
}

function examenAdvanceTeam(gs) {
  const idx = gs.teamOrder.indexOf(gs.currentTeam);
  gs.currentTeam = gs.teamOrder[(idx + 1) % gs.teamOrder.length];
}

function examenMarkCorrect(gs, byPlayerId=null) {
  const q = gs.currentQuestion;
  if (!q) throw makeFlowError('No hay pregunta activa.');
  const team = q.team === 'A' ? gs.teamOrder[0] : gs.teamOrder[1];
  const owningTeam = team; // bank A pertenece al primer equipo
  const isSteal = gs.steal && gs.steal.toTeam;
  const targetTeam = isSteal ? gs.steal.toTeam : owningTeam;
  const points = isSteal ? 5 : q.points;
  // Award points to team members
  state.players.filter(p => p.team === targetTeam && p.connected).forEach(p => {
    p.points = (p.points||0) + points;
  });
  gs.teamScores[targetTeam] = (gs.teamScores[targetTeam]||0) + points;
  gs.scoreEvents.push({ team:targetTeam, delta:points, reason:isSteal ? `Robo correcto (${q.letter})` : `Acertó ${q.letter}`, perPlayer:true, questionId:q.id });
  gs.progress[owningTeam].answered.push(q.id);
  gs.progress[owningTeam].passed = gs.progress[owningTeam].passed.filter(id => id !== q.id);
  gs.progress[owningTeam].wrong = gs.progress[owningTeam].wrong.filter(id => id !== q.id);
  if (isSteal) gs.progress[owningTeam].stolen.push(q.id);
  examenLog(gs, `${targetTeam}: CORRECTO (+${points}) "${q.answer}"`);
  // Record lastAnswerer
  if (byPlayerId) gs.lastAnswerer[targetTeam] = byPlayerId;
  else if (gs.currentAnswererId) gs.lastAnswerer[targetTeam] = gs.currentAnswererId;
  // Advance: si era robo, vuelve el turno al equipo original (rebote consumido)
  gs.currentQuestion = null;
  gs.currentAnswererId = null;
  gs.steal = null;
  // Avanza el pointer del equipo dueño y rota turno al otro equipo
  const ownerProgress = gs.progress[owningTeam];
  ownerProgress.idx = Math.min(ownerProgress.idx + 1, examenCurrentBank(gs, owningTeam).length);
  // Cambia turno al otro equipo si todavía tiene preguntas
  gs.currentTeam = examenOtherTeam(gs, owningTeam) || owningTeam;
  examenLaunchNextQuestion(gs);
}

function examenMarkWrong(gs) {
  const q = gs.currentQuestion;
  if (!q) throw makeFlowError('No hay pregunta activa.');
  const owningTeam = q.team === 'A' ? gs.teamOrder[0] : gs.teamOrder[1];
  if (gs.steal) {
    // Ya estaba siendo robada → robo fallido
    gs.progress[owningTeam].wrong.push(q.id);
    gs.progress[owningTeam].passed = gs.progress[owningTeam].passed.filter(id => id !== q.id);
    examenLog(gs, `Robo fallido en ${q.letter}. Respuesta era: "${q.answer}"`);
    gs.currentQuestion = null;
    gs.steal = null;
    gs.currentAnswererId = null;
    const op = gs.progress[owningTeam]; op.idx = Math.min(op.idx + 1, examenCurrentBank(gs, owningTeam).length);
    gs.currentTeam = examenOtherTeam(gs, owningTeam) || owningTeam;
    examenLaunchNextQuestion(gs);
    return;
  }
  // Primera fallo → abrir robo al otro equipo
  const otherTeam = examenOtherTeam(gs, owningTeam);
  gs.steal = { fromTeam: owningTeam, toTeam: otherTeam, qId: q.id };
  examenLog(gs, `${owningTeam}: INCORRECTO. Rebote a ${otherTeam}.`);
  gs.currentAnswererId = null;
}

function examenPass(gs) {
  const q = gs.currentQuestion;
  if (!q) throw makeFlowError('No hay pregunta activa.');
  if (gs.steal) throw makeFlowError('No se puede pasar durante un robo.');
  const owningTeam = q.team === 'A' ? gs.teamOrder[0] : gs.teamOrder[1];
  if (!gs.progress[owningTeam].passed.includes(q.id)) gs.progress[owningTeam].passed.push(q.id);
  examenLog(gs, `${owningTeam}: PASAPALABRA en ${q.letter}`);
  gs.currentQuestion = null;
  gs.currentAnswererId = null;
  // Avanza pointer y rota
  const op = gs.progress[owningTeam]; op.idx = Math.min(op.idx + 1, examenCurrentBank(gs, owningTeam).length);
  gs.currentTeam = examenOtherTeam(gs, owningTeam) || owningTeam;
  examenLaunchNextQuestion(gs);
}

function examenSkip(gs) {
  const q = gs.currentQuestion;
  if (!q) throw makeFlowError('No hay pregunta activa.');
  const owningTeam = q.team === 'A' ? gs.teamOrder[0] : gs.teamOrder[1];
  gs.progress[owningTeam].wrong.push(q.id);
  examenLog(gs, `${owningTeam}: pregunta saltada por admin (${q.letter})`);
  gs.currentQuestion = null;
  gs.currentAnswererId = null;
  gs.steal = null;
  const op = gs.progress[owningTeam]; op.idx = Math.min(op.idx + 1, examenCurrentBank(gs, owningTeam).length);
  gs.currentTeam = examenOtherTeam(gs, owningTeam) || owningTeam;
  examenLaunchNextQuestion(gs);
}

function examenPickAnswerer(gs, playerId) {
  const p = state.players.find(pl => pl.id === playerId && pl.connected);
  if (!p) throw makeFlowError('Jugador no encontrado o desconectado.');
  const currentTeam = gs.steal ? gs.steal.toTeam : gs.currentTeam;
  if (p.team !== currentTeam) throw makeFlowError('Ese jugador no está en el equipo que responde.');
  if (gs.lastAnswerer?.[currentTeam] === playerId) throw makeFlowError('Ese jugador respondió la pregunta anterior. Que responda otro.');
  gs.currentAnswererId = playerId;
  examenLog(gs, `${currentTeam}: responderá ${p.name}`);
}

function examenFinish(gs) {
  if (gs.pointsApplied) return;
  const [tA, tB] = gs.teamOrder;
  const sA = gs.teamScores[tA]||0;
  const sB = gs.teamScores[tB]||0;
  const winner = sA > sB ? tA : sB > sA ? tB : null;
  gs.winner = winner;
  if (winner) {
    state.players.filter(p => p.team === winner && p.connected).forEach(p => { p.points = (p.points||0) + 50; });
    gs.scoreEvents.push({ team:winner, delta:50, reason:'Equipo ganador', perPlayer:true });
    examenLog(gs, `🏆 GANADOR: ${winner.toUpperCase()} (${Math.max(sA,sB)} pts)`);
  } else {
    examenLog(gs, `Empate (${sA} - ${sB})`);
  }
  const payoutId = `examen-payout-${gs.gameId}`;
  if (!gs.payoutIds.includes(payoutId)) gs.payoutIds.push(payoutId);
  gs.pointsApplied = true;
  examenSetStatus(gs, 'EXAMEN_RESULTS');
  snapshotResults();
  state.round = { ...(state.round||{}), resultReady:true, winner: winner ? { label: examenTeamLabel(winner) } : null, pointsApplied:true };
}

function examenNextSafeAction(gs) {
  if (!gs) return 'Iniciar Último Examen';
  switch (gs.status) {
    case 'EXAMEN_SETUP': return 'Revelar equipos';
    case 'EXAMEN_TEAM_REVEAL': return 'Lanzar intro';
    case 'EXAMEN_INTRO': return 'Empezar primera pregunta';
    case 'EXAMEN_ACTIVE':
      if (!gs.currentQuestion) return 'Lanzar pregunta';
      if (gs.steal) return 'Validar robo (Correcto / Incorrecto)';
      return 'Validar (Correcto / Incorrecto / Pasar)';
    case 'EXAMEN_RESULTS': return 'Mostrar ganador';
    case 'EXAMEN_END': return 'Volver al ranking';
    default: return 'Siguiente acción';
  }
}

function examenPublicState() {
  const gs = state.gameState;
  if (gs?.type !== 'examen') return null;
  const [tA, tB] = gs.teamOrder || ['rojo','azul'];
  return {
    type:'examen',
    status: gs.status,
    gameId: gs.gameId,
    teamOrder: gs.teamOrder,
    teamLabels: gs.teamLabels,
    teamScores: gs.teamScores,
    currentTeam: gs.steal ? gs.steal.toTeam : gs.currentTeam,
    isSteal: !!gs.steal,
    stealInfo: gs.steal,
    currentQuestion: examenPublicQuestion(gs.currentQuestion),
    currentAnswererId: gs.currentAnswererId,
    lastAnswerer: gs.lastAnswerer,
    rosco: {
      [tA]: examenRoscoLetters(gs, tA),
      [tB]: examenRoscoLetters(gs, tB),
    },
    progress: {
      [tA]: {
        answered: gs.progress[tA].answered.length,
        passed: gs.progress[tA].passed.length,
        wrong: gs.progress[tA].wrong.length,
        total: examenCurrentBank(gs, tA).length,
      },
      [tB]: {
        answered: gs.progress[tB].answered.length,
        passed: gs.progress[tB].passed.length,
        wrong: gs.progress[tB].wrong.length,
        total: examenCurrentBank(gs, tB).length,
      },
    },
    winner: gs.winner,
    nextSafeAction: examenNextSafeAction(gs),
    log: (gs.log||[]).slice(-10),
  };
}

function examenPrivateFor(player) {
  const gs = state.gameState;
  if (gs?.type !== 'examen' || !player) return null;
  const pub = examenPublicState();
  const myTeam = player.team;
  const activeTeam = gs.steal ? gs.steal.toTeam : gs.currentTeam;
  const isMyTurn = myTeam === activeTeam;
  const blockedByLast = gs.lastAnswerer?.[myTeam] === player.id;
  const canVolunteer = isMyTurn && !!gs.currentQuestion && !blockedByLast && gs.currentAnswererId !== player.id && gs.status === 'EXAMEN_ACTIVE';
  const teammates = state.players.filter(p => p.team === myTeam && p.connected).map(p => ({ id:p.id, name:p.name }));
  return {
    type:'examen',
    status: gs.status,
    myTeam,
    teamLabel: examenTeamLabel(myTeam),
    teamScore: gs.teamScores?.[myTeam] || 0,
    isMyTurn,
    canVolunteer,
    blockedByLast,
    currentAnswererId: gs.currentAnswererId,
    currentAnswererName: gs.currentAnswererId ? (state.players.find(p=>p.id===gs.currentAnswererId)?.name || null) : null,
    isSteal: !!gs.steal,
    currentQuestion: examenPublicQuestion(gs.currentQuestion),
    teammates,
    rosco: pub?.rosco?.[myTeam] || [],
    progress: pub?.progress?.[myTeam] || null,
    opponentScore: gs.teamScores?.[examenOtherTeam(gs, myTeam)] || 0,
    opponentLabel: examenTeamLabel(examenOtherTeam(gs, myTeam)),
    winner: gs.winner,
    log: (gs.log||[]).slice(-5),
  };
}

function examenBroadcastPrivate() {
  if (state.gameState?.type !== 'examen') return;
  state.players.filter(p => p.connected).forEach(p => {
    const data = examenPrivateFor(p);
    if (data) sendToPlayer(p.id, { type:'game_private', data });
  });
}

function examenAdminState() {
  const gs = state.gameState;
  if (gs?.type !== 'examen') return null;
  return {
    ...examenPublicState(),
    fullCurrentQuestion: examenPublicQuestion(gs.currentQuestion, { revealAnswer:true }),
    teamMembers: gs.teamOrder.reduce((acc, t) => {
      acc[t] = state.players.filter(p => p.team === t).map(p => ({ id:p.id, name:p.name, connected:p.connected, points:p.points||0 }));
      return acc;
    }, {}),
    pointsApplied: gs.pointsApplied,
    log: gs.log || [],
  };
}

function impostorStartNextTurn(gs) {
  if (!gs.turnOrder?.length) impostorBuildTurnOrder(gs);
  if ((gs.currentTurnIndex || 0) >= gs.turnOrder.length) {
    impostorSetStatus(gs, 'IMPOSTOR_DISCUSSION', IMPOSTOR_SECONDS.IMPOSTOR_DISCUSSION);
    return;
  }
  impostorSetStatus(gs, 'IMPOSTOR_TURN_BRIEF', IMPOSTOR_SECONDS.IMPOSTOR_TURN_BRIEF);
}

function impostorResolveVotes(gs) {
  const aliveIds = impostorAliveIds(gs);
  const candidateIds = gs.tieBreak?.active ? gs.tieBreak.candidates : aliveIds;
  const tally = {};
  const voteRows = [];
  Object.entries(gs.votes || {}).forEach(([voterId, targetId]) => {
    if (!aliveIds.includes(voterId)) return;
    if (!candidateIds.includes(targetId)) return;
    tally[targetId] = (tally[targetId] || 0) + 1;
    voteRows.push({ voterId, targetId, correct:(gs.impostors || []).includes(targetId), round:gs.round, tiebreak:!!gs.tieBreak?.active });
  });
  candidateIds.forEach(id => { if (!tally[id]) tally[id] = 0; });
  const maxVotes = Math.max(0, ...Object.values(tally));
  const winners = Object.keys(tally).filter(id => tally[id] === maxVotes && maxVotes > 0);
  gs.voteHistory.push(...voteRows);
  gs.lastVoteTallyPublic = Object.entries(tally)
    .map(([id, count]) => ({ id, name:impostorName(id), count, isTop:count === maxVotes && maxVotes > 0 }))
    .sort((a,b) => b.count - a.count || a.name.localeCompare(b.name));
  gs.voteLeadersPublic = gs.lastVoteTallyPublic.filter(v => v.isTop);
  gs.pendingElimination = null;

  if (winners.length > 1 && !gs.tieBreak?.active) {
    gs.tieBreak = { active:true, candidates:winners, round:1 };
    gs.votes = {};
    impostorSetStatus(gs, 'IMPOSTOR_VOTE_RESULTS', IMPOSTOR_SECONDS.IMPOSTOR_VOTE_RESULTS);
    return { tie:true };
  }

  if (winners.length > 1 && gs.tieBreak?.active) {
    gs.tieBreak = null;
    gs.votes = {};
    gs.pendingElimination = null;
    impostorSetStatus(gs, 'IMPOSTOR_VOTE_RESULTS', IMPOSTOR_SECONDS.IMPOSTOR_VOTE_RESULTS);
    return { noElimination:true };
  }

  gs.tieBreak = null;
  gs.votes = {};
  gs.pendingElimination = winners[0] || null;
  impostorSetStatus(gs, 'IMPOSTOR_VOTE_RESULTS', IMPOSTOR_SECONDS.IMPOSTOR_VOTE_RESULTS);
  return { target:gs.pendingElimination };
}

function impostorEliminatePending(gs) {
  if (gs.pendingElimination && !(gs.eliminated || []).includes(gs.pendingElimination)) {
    gs.eliminated.push(gs.pendingElimination);
  }
  impostorSetStatus(gs, 'IMPOSTOR_ELIMINATION', IMPOSTOR_SECONDS.IMPOSTOR_ELIMINATION);
}

function impostorCheckWin(gs) {
  const aliveIds = impostorAliveIds(gs);
  const impostorAlive = aliveIds.filter(id => (gs.impostors || []).includes(id)).length;
  const normalAlive = aliveIds.length - impostorAlive;
  if (impostorAlive <= 0) gs.winner = 'normals';
  else if (impostorAlive >= normalAlive) gs.winner = 'impostors';
  else gs.winner = null;
  impostorSetStatus(gs, 'IMPOSTOR_CHECK_WIN', IMPOSTOR_SECONDS.IMPOSTOR_CHECK_WIN);
  return gs.winner;
}

function impostorPrepareRound(gs) {
  gs.round = (gs.round || 1) + 1;
  gs.votes = {};
  gs.readyToVote = {};
  gs.tieBreak = null;
  gs.pendingElimination = null;
  impostorBuildTurnOrder(gs);
  impostorSetStatus(gs, 'IMPOSTOR_ROUND_END', IMPOSTOR_SECONDS.IMPOSTOR_ROUND_END);
}

function impostorApplyPayout(gs) {
  const payoutId = `impostor-payout-${gs.gameId}`;
  if ((gs.payoutIds || []).includes(payoutId)) return gs.scoreEvents || [];
  const impostors = new Set(gs.impostors || []);
  const eliminated = new Set(gs.eliminated || []);
  const aliveIds = impostorAliveIds(gs);
  const correctVoteIds = new Set((gs.voteHistory || []).filter(v => v.correct).map(v => v.voterId));
  const impostorVoteCounts = {};
  (gs.voteHistory || []).forEach(v => {
    if (impostors.has(v.targetId)) impostorVoteCounts[v.targetId] = (impostorVoteCounts[v.targetId] || 0) + 1;
  });
  const minImpVotes = Math.min(...[...impostors].map(id => impostorVoteCounts[id] || 0));
  const scoreEvents = [];
  const award = (player, delta, reason) => {
    if (!delta) return;
    player.points = (player.points || 0) + delta;
    scoreEvents.push({ playerId:player.id, name:player.name, team:player.team, delta, reason });
  };
  state.players.forEach(p => {
    if (!gs.players?.some(sp => sp.id === p.id)) return;
    const isImp = impostors.has(p.id);
    const isAlive = aliveIds.includes(p.id);
    if (gs.winner === 'normals' && !isImp && isAlive) award(p, 40, 'Victoria del pueblo');
    if (gs.winner === 'normals' && !isImp && eliminated.has(p.id) && correctVoteIds.has(p.id)) award(p, 20, 'Voto correcto antes de caer');
    if (gs.winner === 'impostors' && isImp && isAlive) award(p, 60, 'Victoria impostora');
    if (gs.winner === 'impostors' && isImp && eliminated.has(p.id) && (gs.round || 1) > 1) award(p, 30, 'Aguanto varias rondas');
    if (correctVoteIds.has(p.id)) award(p, 10, 'Acuso bien');
    if (gs.winner === 'normals' && !isImp && isAlive && aliveIds.filter(id => !impostors.has(id)).length === 1) award(p, 10, 'Superviviente final');
    if (isImp && Number.isFinite(minImpVotes) && (impostorVoteCounts[p.id] || 0) === minImpVotes) award(p, 10, 'Paso desapercibido');
  });
  gs.scoreEvents = scoreEvents;
  gs.payoutIds = [...(gs.payoutIds || []), payoutId];
  return scoreEvents;
}

function impostorFinishGame(gs) {
  impostorApplyPayout(gs);
  const deltas = snapshotResults();
  gs.lastRoundDeltas = deltas;
  impostorSetStatus(gs, 'IMPOSTOR_GAME_END', IMPOSTOR_SECONDS.IMPOSTOR_GAME_END, { force:true });
  state.round = { ...(state.round || {}), resultReady:true, winner:{ label:gs.winner === 'normals' ? 'NORMALES' : 'IMPOSTORES' }, pointsApplied:true };
}

function impostorNext(opts={}) {
  const gs = impostorEnsureGame();
  if (gs.paused && !opts.force) throw makeFlowError('La partida esta pausada.');
  switch (gs.status) {
    case 'IMPOSTOR_LOBBY':
      impostorSetStatus(gs, 'IMPOSTOR_GENERATING', IMPOSTOR_SECONDS.IMPOSTOR_GENERATING);
      if (!gs.word) impostorGeneratePair(gs);
      break;
    case 'IMPOSTOR_GENERATING':
      impostorSelectRoles(gs);
      impostorBuildTurnOrder(gs);
      impostorSetStatus(gs, 'IMPOSTOR_ROLE_REVEAL', IMPOSTOR_SECONDS.IMPOSTOR_ROLE_REVEAL);
      break;
    case 'IMPOSTOR_ROLE_REVEAL':
      impostorStartNextTurn(gs);
      break;
    case 'IMPOSTOR_TURN_BRIEF':
      impostorSetStatus(gs, 'IMPOSTOR_TURN_ACTIVE', IMPOSTOR_SECONDS.IMPOSTOR_TURN_ACTIVE);
      break;
    case 'IMPOSTOR_TURN_ACTIVE':
      impostorSetStatus(gs, 'IMPOSTOR_TURN_RESULT', IMPOSTOR_SECONDS.IMPOSTOR_TURN_RESULT);
      break;
    case 'IMPOSTOR_TURN_RESULT':
      gs.currentTurnIndex = (gs.currentTurnIndex || 0) + 1;
      impostorStartNextTurn(gs);
      break;
    case 'IMPOSTOR_DISCUSSION':
      gs.readyToVote = {};
      gs.votes = {};
      gs.tieBreak = null;
      impostorSetStatus(gs, 'IMPOSTOR_VOTING', IMPOSTOR_SECONDS.IMPOSTOR_VOTING);
      break;
    case 'IMPOSTOR_VOTING':
      impostorResolveVotes(gs);
      break;
    case 'IMPOSTOR_VOTE_RESULTS':
      if (gs.tieBreak?.active) {
        gs.votes = {};
        impostorSetStatus(gs, 'IMPOSTOR_VOTING', IMPOSTOR_SECONDS.IMPOSTOR_TIEBREAK);
      } else if (gs.pendingElimination) {
        impostorEliminatePending(gs);
      } else {
        impostorCheckWin(gs);
      }
      break;
    case 'IMPOSTOR_ELIMINATION':
      impostorCheckWin(gs);
      break;
    case 'IMPOSTOR_CHECK_WIN':
      if (gs.winner) impostorFinishGame(gs);
      else impostorPrepareRound(gs);
      break;
    case 'IMPOSTOR_ROUND_END':
      impostorStartNextTurn(gs);
      break;
    case 'IMPOSTOR_GAME_END':
      break;
    default:
      throw makeFlowError(`Estado impostor desconocido: ${gs.status}`);
  }
  return impostorAdminState(gs);
}

function impostorPause() {
  const gs = impostorEnsureGame();
  if (gs.paused) return;
  gs.paused = true;
  gs.pausedRemaining = gs.phaseEndsAt ? Math.max(0, gs.phaseEndsAt - Date.now()) : null;
  gs.phaseEndsAt = null;
}

function impostorResume() {
  const gs = impostorEnsureGame();
  if (!gs.paused) return;
  gs.paused = false;
  gs.phaseEndsAt = gs.pausedRemaining ? Date.now() + gs.pausedRemaining : null;
  gs.pausedRemaining = null;
}

function impostorRepeatPhase() {
  const gs = impostorEnsureGame();
  const seconds = gs.status === 'IMPOSTOR_VOTING' && gs.tieBreak?.active ? IMPOSTOR_SECONDS.IMPOSTOR_TIEBREAK : (IMPOSTOR_SECONDS[gs.status] || 0);
  gs.phaseStartedAt = Date.now();
  gs.phaseEndsAt = seconds ? Date.now() + seconds * 1000 : null;
  gs.paused = false;
  gs.pausedRemaining = null;
}

function impostorCancel() {
  const gs = impostorEnsureGame();
  gs.winner = 'cancelled';
  snapshotResults();
  impostorSetStatus(gs, 'IMPOSTOR_GAME_END', IMPOSTOR_SECONDS.IMPOSTOR_GAME_END, { force:true, note:'Cancelada por admin' });
}

// ═══════════════════════════════════════════════════════════
// WEBSOCKET
// ═══════════════════════════════════════════════════════════
wss.on('connection', (ws) => {
  const sid = `ws${wsCounter++}`;
  wsClients.set(sid, { ws, playerId:null, role:'unknown' });

  try {
    ws.send(JSON.stringify({ type:'hello', socketId:sid }));
    ws.send(JSON.stringify({ type:'state', data:getPublicState() }));
  } catch {}

  ws.on('message', raw => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    handleMessage(sid, msg, ws);
  });

  ws.on('close', () => {
    const c = wsClients.get(sid);
    if (c?.playerId) {
      const p = state.players.find(pl => pl.id === c.playerId);
      if (p) {
        SessionManager.markDisconnected(p.id);
        // Recheck after 10s: si reconectó, no borrar
        setTimeout(() => {
          const stillConn = [...wsClients.values()].some(cl => cl.playerId === p.id);
          if (!stillConn) { SessionManager.markDisconnected(p.id); pushState(); }
        }, 10000);
      }
    }
    if (c?.role === 'camera' && state.planoMedia?.camera?.socketId === sid) {
      state.planoMedia.camera.connected = false;
      state.planoMedia.camera.disconnectedAt = Date.now();
      pushState();
    }
    wsClients.delete(sid);
  });

  ws.on('error', () => wsClients.delete(sid));
});

function handleMessage(sid, msg, ws) {
  const c = wsClients.get(sid);
  if (!c) return;

  switch (msg.type) {

    case 'role':
      c.role = msg.role; // 'tv' | 'admin' | 'player' | 'camera'
      try { ws.send(JSON.stringify({ type:'state', data:getPublicState() })); } catch {}
      if (c.role === 'admin') {
        try { ws.send(JSON.stringify({ type:'admin_state', data:getAdminState() })); } catch {}
      }
      if (c.role === 'camera') {
        planoEnsureMedia();
        state.planoMedia.camera = { ...(state.planoMedia.camera || {}), connected:true, lastSeenAt:Date.now(), socketId:sid };
        pushState();
      }
      // TV que (re)conecta en pleno dibujo → reenvía todos los trazos
      if (c.role === 'tv') {
        const gs = state.gameState;
        if (gs?.type === 'plano' && state.planoMedia?.frame?.data) {
          try { ws.send(JSON.stringify({ type:'plano_frame', frame:state.planoMedia.frame })); } catch {}
        }
        if (gs?.type === 'pintamonas' && gs.status === 'PINTAMONAS_DRAWING' && gs.strokes?.length) {
          try { ws.send(JSON.stringify({ type:'pinta_strokes_full', strokes:gs.strokes })); } catch {}
        }
      }
      break;

    case 'identify': {
      const p = SessionManager.markConnected(msg.playerId, sid);
      if (p) {
        c.playerId = p.id;
        c.role = 'player';
        // Enviar estado privado
        const ps = playerPrivateState(p.id);
        if (ps.type) { try { ws.send(JSON.stringify({ type:'player_state', data:ps })); } catch {} }
        pushState();
      } else {
        try { ws.send(JSON.stringify({ type:'identify_failed', playerId:msg.playerId })); } catch {}
      }
      break;
    }

    case 'ping':
      try { ws.send(JSON.stringify({ type:'pong', ts:Date.now() })); } catch {}
      break;

    case 'vote': {
      if (!state.vote?.open || !c.playerId) break;
      const opt = state.vote.options.find(o => o.label === msg.option);
      if (!opt) break;
      state.vote.options.forEach(o => {
        const i = (o.voterIds||[]).indexOf(c.playerId);
        if (i !== -1) { o.voterIds.splice(i,1); o.count=Math.max(0,o.count-1); state.vote.total=Math.max(0,state.vote.total-1); }
      });
      if (!opt.voterIds) opt.voterIds=[];
      opt.voterIds.push(c.playerId);
      opt.count++;
      state.vote.total++;
      pushState();
      try { ws.send(JSON.stringify({ type:'vote_ok', option:msg.option })); } catch {}
      break;
    }

    // ── PINTAMONAS: chat libre con detección automática de aciertos ──
    case 'pinta_chat': {
      if (!c.playerId) break;
      pintaChat(c.playerId, msg.text);
      break;
    }

    // ── PINTAMONAS: trazo del dibujante (coords normalizadas 0..1) → TV ──
    case 'pinta_stroke': {
      const gs = state.gameState;
      if (gs.type !== 'pintamonas' || gs.status !== 'PINTAMONAS_DRAWING' || c.playerId !== gs.drawerId) break;
      const d = msg.data || {};
      const s = {
        x0:+d.x0||0, y0:+d.y0||0, x1:+d.x1||0, y1:+d.y1||0,
        c:String(d.c||'#ffffff').slice(0,9), w:Math.max(0.001, +d.w||0.01), e:!!d.e,
      };
      gs.strokes.push(s);
      if (gs.strokes.length > 6000) gs.strokes.splice(0, 1000); // tope de memoria
      sendToRole('tv', { type:'pinta_stroke', data:s });
      break;
    }

    case 'pinta_clear': {
      const gs = state.gameState;
      if (gs.type !== 'pintamonas' || gs.status !== 'PINTAMONAS_DRAWING' || c.playerId !== gs.drawerId) break;
      gs.strokes.push({ clear:true });
      sendToRole('tv', { type:'pinta_clear' });
      break;
    }

    case 'plano_frame': {
      const gs = state.gameState;
      if (!c.playerId || gs.type !== 'plano') break;
      const player = state.players.find(p => p.id === c.playerId);
      if (!player || player.team !== gs.currentTeam) break;
      if (!['prep', 'countdown', 'performing'].includes(gs.phase)) break;
      const data = String(msg.data || '');
      if (!planoIsImageDataUrl(data) || data.length > 420000) break;
      const frame = { data, ts:Date.now(), playerId:c.playerId, team:player.team };
      state.planoMedia = state.planoMedia || { frame:null, photos:[] };
      state.planoMedia.frame = frame;
      sendToRole('tv', { type:'plano_frame', frame });
      if (!state.planoMedia.lastPublicFramePush || Date.now() - state.planoMedia.lastPublicFramePush > 3000) {
        state.planoMedia.lastPublicFramePush = Date.now();
        pushState();
      }
      break;
    }

    case 'plano_camera_frame': {
      const gs = state.gameState;
      if (c.role !== 'camera') break;
      const data = String(msg.data || '');
      if (!planoIsImageDataUrl(data) || data.length > 2600000) break;
      planoEnsureMedia();
      state.planoMedia.camera = { ...(state.planoMedia.camera || {}), connected:true, lastSeenAt:Date.now(), socketId:sid };
      const frame = { data, ts:Date.now(), team:gs.type === 'plano' ? gs.currentTeam : null, camera:true };
      state.planoMedia.frame = frame;
      if (gs.type === 'plano') sendToRole('tv', { type:'plano_frame', frame });
      if (!state.planoMedia.lastPublicFramePush || Date.now() - state.planoMedia.lastPublicFramePush > 3000) {
        state.planoMedia.lastPublicFramePush = Date.now();
        pushState();
      }
      break;
    }

    case 'plano_camera_photo': {
      const gs = state.gameState;
      if (c.role !== 'camera' || gs.type !== 'plano' || gs.phase !== PLANO_STATUS.LIVE) break;
      const data = String(msg.data || '');
      if (!planoIsImageDataUrl(data) || data.length > 4200000) break;
      planoEnsureMedia();
      state.planoMedia.frame = { data, ts:Date.now(), team:gs.currentTeam, camera:true };
      state.planoMedia.camera = { ...(state.planoMedia.camera || {}), connected:true, lastSeenAt:Date.now(), socketId:sid };
      const photo = planoCapturePhoto(`T+${String((gs.captures || []).length * 5 + 5).padStart(2, '0')}`);
      if (photo) pushState();
      break;
    }

    case 'plano_capture': {
      const gs = state.gameState;
      if (!c.playerId || gs.type !== 'plano') break;
      const player = state.players.find(p => p.id === c.playerId);
      if (!player || player.team !== gs.currentTeam) break;
      const photo = planoCapturePhoto('CAPTURA');
      if (photo) pushState();
      break;
    }

    case 'impostor_vote': {
      const gs = state.gameState;
      if (gs.type !== 'impostor' || gs.status !== 'IMPOSTOR_VOTING' || !c.playerId) break;
      if ((gs.eliminated || []).includes(c.playerId)) break;
      if (gs.votes?.[c.playerId]) break;
      const targetId = msg.targetId;
      const candidates = gs.tieBreak?.active ? (gs.tieBreak.candidates || []) : impostorAliveIds(gs);
      if (targetId === c.playerId || !candidates.includes(targetId) || (gs.eliminated || []).includes(targetId)) break;
      gs.votes[c.playerId] = targetId;
      const total = impostorAliveIds(gs, true).length;
      if (Object.keys(gs.votes).length >= total) impostorNext({ force:true });
      pushState();
      try { ws.send(JSON.stringify({ type:'impostor_vote_ok', targetId })); } catch {}
      break;
    }

    case 'impostor_ready': {
      const gs = state.gameState;
      if (gs.type !== 'impostor' || gs.status !== 'IMPOSTOR_DISCUSSION' || !c.playerId) break;
      if ((gs.eliminated || []).includes(c.playerId)) break;
      gs.readyToVote = gs.readyToVote || {};
      gs.readyToVote[c.playerId] = Date.now();
      const aliveIds = impostorAliveIds(gs);
      const aliveTotal = aliveIds.length;
      const minDiscussionReached = Date.now() >= (gs.phaseStartedAt || Date.now()) + IMPOSTOR_MIN_DISCUSSION_MS;
      const aliveReady = Object.keys(gs.readyToVote).filter(id => aliveIds.includes(id)).length;
      if (minDiscussionReached && aliveReady > aliveTotal / 2) impostorNext({ force:true });
      pushState();
      break;
    }

    case 'suggest': {
      if (!msg.title || !c.playerId) break;
      const p = state.players.find(pl=>pl.id===c.playerId);
      state.music.suggestions.push({ title:msg.title, artist:msg.artist||'', addedBy:p?.name||'alguien', at:Date.now() });
      if (state.music.suggestions.length > 60) state.music.suggestions.shift();
      pushState();
      break;
    }

    // ── CASO CERRADO: jurado vota ───────────────────────────
    case 'caso_vote': {
      const gs = state.gameState;
      if (gs.type !== 'caso' || casoNormalizePhase(gs.phase) !== 'CASO_VOTING' || !c.playerId) break;
      const priv = gs.briefings?.[c.playerId];
      if (priv?.role !== 'jury') break;
      const rawVote = msg.vote || msg.voto;
      const vote = rawVote === 'CULPABLE' ? 'GUILTY' : rawVote === 'INOCENTE' ? 'INNOCENT' : rawVote;
      if (!['GUILTY','INNOCENT'].includes(vote) || gs.veredictoVotes?.[c.playerId]) break;
      gs.veredictoVotes[c.playerId] = vote;
      try { ws.send(JSON.stringify({ type:'caso_vote_ok', voto:vote, vote })); } catch {}
      pushState();
      break;
    }

    // ── ÚLTIMO EXAMEN: jugador se ofrece a responder ────────
    case 'examen_volunteer': {
      try {
        const gs = state.gameState;
        if (gs?.type !== 'examen' || !c.playerId) break;
        const p = state.players.find(pl => pl.id === c.playerId);
        if (!p?.connected) break;
        const activeTeam = gs.steal ? gs.steal.toTeam : gs.currentTeam;
        if (p.team !== activeTeam) { try { ws.send(JSON.stringify({ type:'examen_error', error:'No es el turno de tu equipo' })); } catch {} ; break; }
        if (gs.lastAnswerer?.[activeTeam] === p.id) { try { ws.send(JSON.stringify({ type:'examen_error', error:'Ya respondiste en la pregunta anterior' })); } catch {} ; break; }
        if (!gs.currentQuestion) { try { ws.send(JSON.stringify({ type:'examen_error', error:'Espera a que se lance una pregunta' })); } catch {} ; break; }
        gs.currentAnswererId = p.id;
        examenLog(gs, `${activeTeam}: ${p.name} se ofrece a responder`);
        examenBroadcastPrivate();
        try { ws.send(JSON.stringify({ type:'examen_volunteer_ok' })); } catch {}
        pushState();
      } catch (e) {
        try { ws.send(JSON.stringify({ type:'examen_error', error:e.message })); } catch {}
      }
      break;
    }

    // ── CONTRABANDO: jugador entrega objeto ─────────────────
    case 'contrabando_submit': {
      try { ws.send(JSON.stringify({ type:'contrabando_submitted', ignored:true })); } catch {}
      break;
    }

    // ── MENTIROSO: jugar carta ──────────────────────────────
    case 'mentiroso_play': {
      try {
        if (!c.playerId) break;
        mentirosoRegisterPlay(c.playerId, msg.data || msg);
        pushState();
        try { ws.send(JSON.stringify({ type:'mentiroso_play_ok' })); } catch {}
      } catch (e) {
        try { ws.send(JSON.stringify({ type:'mentiroso_error', error:e.message })); } catch {}
      }
      break;
    }

    case 'mentiroso_challenge': {
      try {
        if (!c.playerId) break;
        mentirosoChallenge(c.playerId);
        pushState();
        try { ws.send(JSON.stringify({ type:'mentiroso_challenge_ok' })); } catch {}
      } catch (e) {
        try { ws.send(JSON.stringify({ type:'mentiroso_error', error:e.message })); } catch {}
      }
      break;
    }

    case 'admin_action': {
      if (msg.password !== ADMIN_PASSWORD) {
        try { ws.send(JSON.stringify({ type:'error', msg:'No autorizado' })); } catch {}
        break;
      }
      c.role = 'admin';
      handleAdminAction(msg.action, msg.data);
      break;
    }
  }
}

function handleAdminAction(action, data) {
  switch (action) {
    case 'phase': state.phase = data; break;
    case 'game': {
      const game = gameByIdOrName(data);
      state.activeGame = game ? game.name : data;
      break;
    }
    case 'music': state.music.current = data; break;
    case 'kick': state.players = state.players.filter(p=>p.id!==data); break;
    case 'add_points': {
      const p = state.players.find(pl=>pl.id===data.id);
      if (p) p.points = Math.max(0,(p.points||0)+(data.delta||0));
      break;
    }
    case 'start_impostor': {
      state.activeGame = 'EL IMPOSTOR';
      markGamePlayed(gameByIdOrName('impostor'));
      startImpostor(); state.phase='GAME_ACTIVE'; break;
    }
    case 'start_pintamonas': {
      state.gameState.pointsSnapshot={};
      state.players.forEach(p=>{ state.gameState.pointsSnapshot[p.id]=p.points||0; });
      state.activeGame = 'EL PINTAMONAS';
      markGamePlayed(gameByIdOrName('pintamonas'));
      startPintamonas(); state.phase='GAME'; break;
    }
    case 'pinta_skip': {
      const gs = state.gameState;
      if (gs?.type === 'pintamonas') {
        if (gs.status === 'PINTAMONAS_DRAWING') pintaEndRound(gs, 'skip');
        else if (gs.status === 'PINTAMONAS_ROUND_END') pintaNextOrEnd(gs);
        else if (gs.status === 'PINTAMONAS_LOBBY') pintaBeginRound(gs);
        else if (gs.status === 'PINTAMONAS_GENERATING') pintaToPreparation(gs);
        else if (gs.status === 'PINTAMONAS_PREPARATION') pintaToDrawing(gs);
      }
      break;
    }
    case 'pinta_end': {
      const gs = state.gameState;
      if (gs?.type === 'pintamonas') pintaGameEnd(gs);
      break;
    }
    case 'start_mentiroso': {
      state.gameState.pointsSnapshot={};
      state.players.forEach(p=>{ state.gameState.pointsSnapshot[p.id]=p.points||0; });
      state.activeGame = 'EL MENTIROSO';
      markGamePlayed(gameByIdOrName('mentiroso'));
      startMentiroso(); state.phase='GAME'; break;
    }
    case 'start_caso': {
      state.gameState.pointsSnapshot={};
      state.players.forEach(p=>{ state.gameState.pointsSnapshot[p.id]=p.points||0; });
      state.activeGame = 'CASO CERRADO';
      markGamePlayed(gameByIdOrName('caso'));
      startCaso(); state.phase='GAME'; break;
    }
    case 'start_contrabando': {
      state.gameState.pointsSnapshot={};
      state.players.forEach(p=>{ state.gameState.pointsSnapshot[p.id]=p.points||0; });
      state.activeGame = 'CONTRABANDO';
      markGamePlayed(gameByIdOrName('contrabando'));
      startContrabando(); state.phase='GAME'; break;
    }
    case 'start_examen': {
      state.gameState.pointsSnapshot={};
      state.players.forEach(p=>{ state.gameState.pointsSnapshot[p.id]=p.points||0; });
      state.activeGame = 'ÚLTIMO EXAMEN';
      markGamePlayed(gameByIdOrName('examen'));
      startExamen(); state.phase='GAME'; break;
    }
    case 'impostor_voting': {
      if (state.gameState.type==='impostor') {
        const gs = state.gameState;
        while (gs.status !== 'IMPOSTOR_DISCUSSION' && gs.status !== 'IMPOSTOR_GAME_END') impostorNext({ force:true });
        if (gs.status === 'IMPOSTOR_DISCUSSION') impostorNext({ force:true });
      }
      break;
    }
  }
  pushState();
}

// Heartbeat — limpiar conexiones muertas
setInterval(() => {
  const gs = state.gameState;
  if (gs?.type !== 'impostor' || !gs.phaseEndsAt || gs.paused) return;
  if (Date.now() < gs.phaseEndsAt) return;
  try {
    if (gs.status === 'IMPOSTOR_GAME_END') {
      gs.phaseEndsAt = null;
      if (normalizePhase(state.phase) === 'GAME_ACTIVE') setPhase('RESULTS', { force:true });
      pushState();
      return;
    }
    impostorNext({ force:true });
    pushState();
  } catch (err) {
    addAdminLog(`Impostor auto fallo: ${err.message}`, 'warn');
    pushState();
  }
}, 500);

// Bucle de tiempo del Pintamonas (transiciones automáticas, pistas, fin de ronda)
setInterval(() => {
  try { pintaTick(); }
  catch (err) { addAdminLog(`Pintamonas auto fallo: ${err.message}`, 'warn'); }
}, 250);

setInterval(() => {
  const gs = state.gameState;
  if (gs?.type !== 'contrabando') return;
  try {
    // Cierre de briefing -> arranca operación
    if (gs.status === CONTRABANDO_STATUS.BRIEFING && gs.timerEnd && Date.now() >= gs.timerEnd) {
      contrabandoStartObjective(gs);
      pushState();
      return;
    }
    // Motor de ritmo (pulsos, eventos, final rush, deadlines)
    const changed = contrabandoTick();
    if (changed) pushState();
  } catch (err) {
    addAdminLog(`Contrabando auto fallo: ${err.message}`, 'warn');
  }
}, 1000);



setInterval(() => {
  for (const [id, c] of wsClients) {
    if (c.ws.readyState > 1) wsClients.delete(id);
  }
}, 30000);

// ═══════════════════════════════════════════════════════════
// INICIO
// ═══════════════════════════════════════════════════════════
async function startServer() {
  await loadPersistentState();
  if (state.gameState?.type === 'mentiroso') mentirosoScheduleChallengeClose(state.gameState);

  server.listen(PORT, '0.0.0.0', () => {
  const ip = getLocalIP();
  const L = '─'.repeat(42);
  console.log(`\n  🌙  LA ÚLTIMA NOCHE  ·  SERVIDOR`);
  console.log(`  ${L}`);
  console.log(`  TV    →  http://${ip}:${PORT}/`);
  console.log(`  Móvil →  http://${ip}:${PORT}/mobile`);
  console.log(`  Admin →  http://${ip}:${PORT}/admin`);
  console.log(`  ${L}`);
  console.log(`  Contraseña admin: ${ADMIN_PASSWORD}`);
  console.log(`  IP local: ${ip}  Puerto: ${PORT}\n`);
  });
}

if (require.main === module) {
  startServer().catch(err => {
    console.error('No se pudo iniciar el servidor:', err);
    process.exit(1);
  });
}

module.exports = { app, server, startServer };
