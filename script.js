// ============================================================
// CONFIGURAÇÃO E ESTADO DO JOGO
// ============================================================

const GENERATIONS = {
    1: { start: 1,   end: 151 },
    2: { start: 152, end: 251 },
    3: { start: 252, end: 386 },
    4: { start: 387, end: 493 },
    5: { start: 494, end: 649 }
};

let currentGeneration = 1;
let score = 0;
let currentPokemon = null;
let correctAnswerName = '';
let isAnswering = false;

// Áudio da pergunta ("Quem é esse Pokémon?")
const questionAudio = new Audio('qualopokemon.mp3');
questionAudio.preload = 'auto';

// Elementos do DOM
const startScreen = document.getElementById('start-screen');
const gameScreen = document.getElementById('game-screen');
const scoreEl = document.getElementById('score');
const currentGenEl = document.getElementById('current-gen');
const pokemonImage = document.getElementById('pokemon-image');
const optionsContainer = document.getElementById('options-container');
const feedbackEl = document.getElementById('feedback');
const nextBtn = document.getElementById('next-btn');
const questionText = document.querySelector('.question-text');

// ============================================================
// FUNÇÕES AUXILIARES
// ============================================================

function getRandomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function capitalize(str) {
    return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Toca o áudio "Quem é esse Pokémon?" do início.
 * Reinicia o currentTime para garantir que sempre comece do zero,
 * mesmo que a rodada anterior tenha sido interrompida.
 */
function playQuestionSound() {
    try {
        questionAudio.currentTime = 0;
        const playPromise = questionAudio.play();
        // Navegadores modernos retornam uma Promise em play()
        if (playPromise !== undefined) {
            playPromise.catch(err => {
                // Autoplay bloqueado ou arquivo ausente — apenas avisa no console
                console.warn('Áudio não pôde tocar:', err);
            });
        }
    } catch (err) {
        console.warn('Erro ao tocar áudio:', err);
    }
}

// ============================================================
// INTEGRAÇÃO COM AS APIS
// ============================================================

/**
 * Busca dados de um Pokémon na PokéAPI (imagem, nome em inglês).
 */
async function fetchPokemonFromPokeAPI(id) {
    const response = await fetch(`https://pokeapi.co/api/v2/pokemon/${id}`);
    if (!response.ok) throw new Error(`PokéAPI falhou para ID ${id}`);
    return await response.json();
}

/**
 * Busca o nome traduzido em português na TCGdex API.
 * A TCGdex usa o nome em inglês como termo de busca.
 */
async function fetchPortugueseName(englishName) {
    try {
        const response = await fetch(
            `https://api.tcgdex.net/v2/pt-br/cards?name=${encodeURIComponent(englishName)}`
        );
        
        if (!response.ok) return capitalize(englishName);
        
        const cards = await response.json();
        
        if (Array.isArray(cards) && cards.length > 0) {
            for (const card of cards) {
                if (card.name && card.name.length < 20) {
                    const cleanName = card.name.split(' ')[0];
                    if (cleanName.length > 1) {
                        return cleanName;
                    }
                }
            }
            return cards[0].name || capitalize(englishName);
        }
        
        return capitalize(englishName);
    } catch (error) {
        console.warn(`Tradução falhou para ${englishName}:`, error);
        return capitalize(englishName);
    }
}

/**
 * Busca um Pokémon completo (dados da PokéAPI + nome PT da TCGdex).
 */
async function fetchPokemonData(id) {
    const pokemonData = await fetchPokemonFromPokeAPI(id);
    const englishName = pokemonData.name;
    const portugueseName = await fetchPortugueseName(englishName);
    
    return {
        id: pokemonData.id,
        name: portugueseName,
        englishName: englishName,
        image: pokemonData.sprites.other['official-artwork'].front_default
            || pokemonData.sprites.front_default
    };
}

// ============================================================
// LÓGICA DO JOGO
// ============================================================

async function pickRandomPokemon() {
    const gen = GENERATIONS[currentGeneration];
    const randomId = getRandomInt(gen.start, gen.end);
    return await fetchPokemonData(randomId);
}

async function generateDistractors(correctPokemon) {
    const gen = GENERATIONS[currentGeneration];
    const distractors = [];
    const usedIds = new Set([correctPokemon.id]);
    
    while (distractors.length < 3) {
        const randomId = getRandomInt(gen.start, gen.end);
        
        if (usedIds.has(randomId)) continue;
        usedIds.add(randomId);
        
        try {
            const data = await fetchPokemonData(randomId);
            if (!distractors.some(d => d.name === data.name) && data.name !== correctPokemon.name) {
                distractors.push(data);
            }
        } catch (e) {
            console.warn(`Falha ao buscar distrator ${randomId}`, e);
        }
    }
    
    return distractors;
}

function shuffle(array) {
    const arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

/**
 * Carrega uma nova rodada.
 */
async function loadRound() {
    // Reseta estado visual
    isAnswering = false;
    feedbackEl.textContent = '';
    nextBtn.classList.add('hidden');
    pokemonImage.classList.remove('revealed');
    optionsContainer.innerHTML = '';
    
    pokemonImage.src = '';
    pokemonImage.alt = 'Carregando...';
    questionText.textContent = 'Quem é esse Pokémon?';
    
    // 🔉 Toca o áudio "Quem é esse Pokémon?" ao trocar de Pokémon
    playQuestionSound();
    
    try {
        const correct = await pickRandomPokemon();
        currentPokemon = correct;
        correctAnswerName = correct.name;
        
        pokemonImage.src = correct.image;
        
        const distractors = await generateDistractors(correct);
        const allOptions = shuffle([correct, ...distractors]);
        
        allOptions.forEach(pokemon => {
            const btn = document.createElement('button');
            btn.className = 'option-btn';
            btn.textContent = pokemon.name;
            btn.dataset.name = pokemon.name;
            btn.addEventListener('click', () => handleAnswer(btn, pokemon.name));
            optionsContainer.appendChild(btn);
        });
        
    } catch (error) {
        console.error('Erro ao carregar rodada:', error);
        feedbackEl.textContent = 'Erro ao carregar. Tente novamente.';
    }
}

function handleAnswer(button, chosenName) {
    if (isAnswering) return;
    isAnswering = true;
    
    const isCorrect = chosenName === correctAnswerName;
    
    const allButtons = optionsContainer.querySelectorAll('.option-btn');
    allButtons.forEach(btn => btn.disabled = true);
    
    if (isCorrect) {
        button.classList.add('correct');
        score++;
        scoreEl.textContent = score;
        feedbackEl.textContent = '🎉 Acertou!';
        feedbackEl.style.color = '#2ecc71';
    } else {
        button.classList.add('wrong');
        allButtons.forEach(btn => {
            if (btn.dataset.name === correctAnswerName) {
                btn.classList.add('correct');
            }
        });
        feedbackEl.textContent = `❌ Errou! Era ${correctAnswerName}.`;
        feedbackEl.style.color = '#e74c3c';
    }
    
    pokemonImage.classList.add('revealed');
    nextBtn.classList.remove('hidden');
}

// ============================================================
// EVENT LISTENERS
// ============================================================

document.querySelectorAll('.diff-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
        currentGeneration = parseInt(btn.dataset.gen);
        currentGenEl.textContent = currentGeneration;
        score = 0;
        scoreEl.textContent = score;
        
        startScreen.classList.remove('active');
        gameScreen.classList.add('active');
        
        await loadRound();
    });
});

nextBtn.addEventListener('click', async () => {
    await loadRound();
});