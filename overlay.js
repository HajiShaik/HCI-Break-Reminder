// overlay.js — page context UI (full ring + badge)

(function () {
  if (window.SBROverlay) return;

  // --- Interactive Challenge Generator ---
  
  const PUZZLE_OPTIONS = [
    { value: "math", label: "Quick Math" }, 
    { value: "word_scramble", label: "Word Scramble" },
    { value: "logic_question", label: "Simple Logic Question" },
    { value: "color_match", label: "Color Match" }
  ];

  function generateMathPuzzle() {
    const ops = ['+', '×']; 
    const op = ops[Math.floor(Math.random() * ops.length)];
    const num1 = Math.floor(Math.random() * 9) + 2; 
    const num2 = Math.floor(Math.random() * 9) + 2; 
    let answer = op === '+' ? num1 + num2 : num1 * num2;
    return {
      question: `Focus Challenge: What is ${num1} ${op} ${num2}?`,
      answer: String(answer),
      placeholder: "Answer (number)...",
      inputStyle: { width: "80px" },
      inputType: "number"
    };
  }

  function generateWordScramble() {
    const words = ["focus", "break", "reset", "mindful", "calm", "energize", "stretch", "hydrate"];
    const targetWord = words[Math.floor(Math.random() * words.length)];
    
    const shuffle = (str) => {
      let a = str.split(""), n = a.length;
      do {
        for(let i = n - 1; i > 0; i--) {
          let j = Math.floor(Math.random() * (i + 1));
          [a[i], a[j]] = [a[j], a[i]]; // Swap
        }
      } while (a.join("") === targetWord);
      return a.join("");
    };

    const scrambledWord = shuffle(targetWord);

    return {
      question: `Unscramble this word: ${scrambledWord.toUpperCase()}`,
      answer: targetWord,
      placeholder: "Unscrambled word...",
      inputStyle: { width: "120px" },
      inputType: "text"
    };
  }

  function generateLogicQuestion() {
    const puzzles = [
        { q: "What is always coming, but never arrives?", a: "tomorrow" },
        { q: "I have keys, but open no locks. I have a space, but no room. What am I?", a: "keyboard" },
        { q: "What two things can you never eat for breakfast?", a: "lunch and dinner" },
        { q: "What is full of holes but still holds water?", a: "sponge" }
    ];
    const puzzle = puzzles[Math.floor(Math.random() * puzzles.length)];

    return {
      question: `Quick Logic Question: ${puzzle.q}`,
      answer: puzzle.a,
      placeholder: "Short answer...",
      inputStyle: { width: "180px" },
      inputType: "text"
    };
  }
  
  function generateColorMatch() {
      const colors = ['Red', 'Blue', 'Green', 'Yellow', 'Purple', 'Orange'];
      const targetColor = colors[Math.floor(Math.random() * colors.length)];
      const mismatchColor = colors.filter(c => c !== targetColor)[Math.floor(Math.random() * (colors.length - 1))];
      
      const isMatch = Math.random() < 0.5;
      
      return {
          question: `Do the word and the color match? (Type: Yes or No)`,
          textToDisplay: isMatch ? targetColor : mismatchColor,
          colorToUse: targetColor.toLowerCase(),
          answer: isMatch ? "yes" : "no",
          placeholder: "Type Yes or No...",
          inputStyle: { width: "100px" },
          inputType: "text",
          isColorMatch: true
      };
  }

  function getPuzzle(type) {
    if (type === 'word_scramble') return generateWordScramble();
    if (type === 'logic_question') return generateLogicQuestion();
    if (type === 'color_match') return generateColorMatch();
    return generateMathPuzzle();
  }
  // ------------------------------------------

  const SBROverlay = {
    show(text, seconds = 20, origin = "local", domain = "N/A", duration = "N/A") { 
      const old = document.getElementById("sbr-overlay");
      if (old) old.remove();

      let timer = null;
      let puzzleSolved = false; 

      // --- DOM Setup ---
      const root = document.createElement("div");
      root.id = "sbr-overlay";
      
      const card = document.createElement("div");
      card.className = "sbr-card";
      
      // Header
      const header = document.createElement("div");
      header.className = "sbr-header";
      
      const icon = document.createElement("div");
      icon.className = "sbr-icon";
      icon.textContent = "⏱️";
      const title = document.createElement("div");
      title.className = "sbr-title";
      title.textContent = "Micro-break";
      const badge = document.createElement("div");
      badge.className = "sbr-badge";
      badge.textContent = origin === "AI" ? "AI message" : "Local message";
      
      header.appendChild(icon);
      header.appendChild(title);
      header.appendChild(badge);

      // Message text
      const p = document.createElement("div");
      p.className = "sbr-text";
      p.textContent = text;
      
      card.appendChild(header);
      card.appendChild(p);

      // --- Active Site Tracking Display (NEW) ---
      if (domain !== "N/A" && domain !== "Internal Page" && domain !== "Invalid URL" && domain !== "No active tab") {
          const tracking = document.createElement("div");
          tracking.className = "sbr-diag"; 
          tracking.style.marginTop = "0px";
          tracking.style.marginBottom = "15px";
          tracking.style.fontSize = "12px";
          tracking.style.textAlign = "center";
          tracking.innerHTML = `<strong>Current Site:</strong> ${domain} | <strong>Time Active:</strong> ${duration}`;
          card.appendChild(tracking);
      }
      // --- End Tracking Display ---
      
      // --- Puzzle Dropdown ---
      const dropdownLabel = document.createElement("label");
      dropdownLabel.textContent = "Choose your focus challenge:";
      dropdownLabel.style.marginBottom = "5px";
      dropdownLabel.style.display = "block";
      dropdownLabel.style.fontSize = "13px";
      dropdownLabel.style.color = "var(--sbr-muted)"; 
      
      const puzzleSelect = document.createElement("select");
      puzzleSelect.id = "sbr-puzzle-select";
      puzzleSelect.style.marginBottom = "10px";
      PUZZLE_OPTIONS.forEach(opt => {
          const option = document.createElement('option');
          option.value = opt.value;
          option.textContent = opt.label;
          puzzleSelect.appendChild(option);
      });
      dropdownLabel.appendChild(puzzleSelect);
      card.appendChild(dropdownLabel); 
      
      // --- Interactive Challenge Container ---
      const challengeWrap = document.createElement("div");
      challengeWrap.id = "sbr-puzzle-wrap";
      challengeWrap.style.marginTop = "10px";
      challengeWrap.style.padding = "10px";
      challengeWrap.style.backgroundColor = "var(--sbr-bg)"; 
      challengeWrap.style.borderRadius = "8px";
      card.appendChild(challengeWrap);
      
      // --- Buttons (Need to be defined early for puzzle logic) ---
      const btnSkip = document.createElement("button");
      btnSkip.className = "ghost";
      btnSkip.textContent = "Skip Puzzle";
      btnSkip.onclick = () => { if (timer) clearInterval(timer); root.remove(); };

      const btnStart = document.createElement("button");
      btnStart.textContent = `Start ${seconds}s stretch`;
      btnStart.disabled = true;

      // --- Dynamic Challenge Renderer ---
      const renderChallenge = (type, focus = false) => {
          challengeWrap.innerHTML = '';
          puzzleSolved = false;
          btnStart.disabled = true;
          btnSkip.textContent = "Skip Puzzle";

          const puzzle = getPuzzle(type);

          const challengeQ = document.createElement("div");
          challengeQ.textContent = puzzle.question;
          challengeQ.style.fontWeight = "600";
          challengeQ.style.marginBottom = "8px";
          challengeQ.style.color = "var(--sbr-accent)"; 

          const input = document.createElement("input");
          input.id = "sbr-puzzle-input";
          input.type = puzzle.inputType || "text";
          input.placeholder = puzzle.placeholder; 
          
          Object.assign(input.style, {
            padding: "6px",
            backgroundColor: "var(--sbr-card)", 
            color: "var(--sbr-fg)", 
            border: "1px solid var(--sbr-ghost)", 
            borderRadius: "4px",
            textAlign: "center",
            marginLeft: "10px", 
            width: puzzle.inputStyle.width || "100px",
            transition: "border 0.2s"
          });

          const feedback = document.createElement("span");
          feedback.id = "sbr-puzzle-feedback";
          feedback.style.marginLeft = "15px";
          feedback.style.fontWeight = "600";
          feedback.style.fontSize = "13px";
          
          let colorMatchEl;
          if (puzzle.isColorMatch) {
              colorMatchEl = document.createElement("span");
              colorMatchEl.textContent = puzzle.textToDisplay; 
              colorMatchEl.setAttribute('data-color', puzzle.colorToUse);
              colorMatchEl.style.fontSize = "18px";
              colorMatchEl.style.fontWeight = "bold";
          }
          
          const checkPuzzle = (e) => {
            if(puzzleSolved) return;
            
            const userAnswer = String(e.target.value).trim().toLowerCase();
            let isCorrect = false;

            if (puzzle.isColorMatch) {
                 isCorrect = (userAnswer === "yes" && puzzle.answer === "yes") || 
                             (userAnswer === "no" && puzzle.answer === "no");
            } else if (puzzle.question.includes('Unscramble')) {
                isCorrect = userAnswer === puzzle.answer.toLowerCase();
            } else if (puzzle.inputType === 'number') {
                isCorrect = userAnswer.replace(/[^\d]/g, '') === puzzle.answer; 
            } else { 
                 isCorrect = userAnswer.includes(puzzle.answer.toLowerCase());
            }

            if (isCorrect) {
              puzzleSolved = true;
              feedback.textContent = "✅ Correct! Stretch time unlocked.";
              feedback.style.color = "var(--sbr-success)"; 
              input.disabled = true;
              input.style.border = "1px solid var(--sbr-success)"; 
              btnStart.disabled = false;
              btnSkip.textContent = "Dismiss Reminder"; 
            } else {
              feedback.textContent = "❌ Incorrect. Try again.";
              feedback.style.color = "var(--sbr-error)"; 
              input.style.border = "1px solid var(--sbr-error)"; 
              btnStart.disabled = true; 
              btnSkip.textContent = "Skip Puzzle";
            }
          };

          input.addEventListener("change", checkPuzzle);
          input.addEventListener("blur", checkPuzzle);
          input.addEventListener("keyup", (e) => { 
              if (e.key === 'Enter') checkPuzzle(e); 
              else {
                 if (input.style.borderColor === 'var(--sbr-error)') { 
                     input.style.borderColor = 'var(--sbr-ghost)'; 
                 }
              }
          });
          
          const inputLine = document.createElement("div");
          inputLine.style.display = "flex";
          inputLine.style.alignItems = "center";
          
          if (colorMatchEl) {
              inputLine.appendChild(colorMatchEl);
              inputLine.style.gap = "15px";
          }
          
          inputLine.appendChild(input);
          inputLine.appendChild(feedback);

          challengeWrap.appendChild(challengeQ);
          challengeWrap.appendChild(inputLine);
          
          if (focus) input.focus();
      }
      
      puzzleSelect.addEventListener('change', (e) => renderChallenge(e.target.value, true));
      
      // Initial render with the default 'math' puzzle
      renderChallenge('math', true); 

      // --- Countdown Block (Timer/Buttons) ---
      const countdown = document.createElement("div");
      countdown.className = "sbr-countdown";
      
      // Ring (left column)
      const ringWrap = document.createElement("div");
      ringWrap.className = "sbr-count-ring";
      const svgNS = "http://www.w3.org/2000/svg";
      const size = 60, r = 26, c = 2 * Math.PI * r;
      const svg = document.createElementNS(svgNS, "svg");
      svg.setAttribute("width", size);
      svg.setAttribute("height", size);
      svg.classList.add("sbr-ring");
      const bg = document.createElementNS(svgNS, "circle");
      bg.setAttribute("cx", size / 2);
      bg.setAttribute("cy", size / 2);
      bg.setAttribute("r", r);
      bg.classList.add("sbr-ring-bg");
      const fg = document.createElementNS(svgNS, "circle");
      fg.setAttribute("cx", size / 2);
      fg.setAttribute("cy", size / 2);
      fg.setAttribute("r", r);
      fg.classList.add("sbr-ring-fg");
      fg.style.strokeDasharray = `${c}`;
      fg.style.strokeDashoffset = "0"; 
      svg.appendChild(bg);
      svg.appendChild(fg);
      ringWrap.appendChild(svg);
      
      // Seconds (placed absolutely over the ring)
      const secs = document.createElement("div");
      secs.className = "sbr-seconds";
      secs.textContent = String(seconds);
      ringWrap.appendChild(secs); 
      
      // Actions/Buttons (right column)
      const right = document.createElement("div");
      const actions = document.createElement("div");
      actions.className = "sbr-actions";
      
      actions.appendChild(btnStart);
      actions.appendChild(btnSkip);

      right.appendChild(actions); 

      const progress = document.createElement("div");
      progress.className = "sbr-progress";
      const bar = document.createElement("div");
      bar.className = "sbr-bar";
      progress.appendChild(bar);

      // --- Timer Logic (Start button handler) ---
      btnStart.onclick = () => {
        if (!puzzleSolved) return; 
        
        btnStart.disabled = true;
        btnSkip.disabled = true;
        btnSkip.textContent = "Stretching...";
        puzzleSelect.disabled = true;
        
        dropdownLabel.style.display = 'none';
        challengeWrap.style.display = 'none';
        
        const start = Date.now();
        const total = seconds * 1000;
        
        timer = setInterval(() => {
          const elapsed = Date.now() - start;
          const remain = Math.max(0, seconds - Math.floor(elapsed / 1000));
          secs.textContent = String(remain);
          const ratio = Math.min(1, elapsed / total);
          bar.style.width = `${Math.round(ratio * 100)}%`;
          fg.style.strokeDashoffset = `${c * ratio}`;
          
          if (elapsed >= total) {
            clearInterval(timer);
            root.remove();
          }
        }, 250);
      };

      countdown.appendChild(ringWrap);
      countdown.appendChild(right); 

      card.appendChild(countdown);
      card.appendChild(progress); 

      root.appendChild(card);
      document.documentElement.appendChild(root);
    }
  };

  window.SBROverlay = SBROverlay;

  // Bridge 
  window.addEventListener("message", (e) => {
    if (e?.data?.type === "SBR_SHOW_FROM_CS") {
      const { text, stretch, origin, domain, duration } = e.data.payload || {}; 
      SBROverlay.show(
        text || "Time for a micro-break.", 
        stretch || 20, 
        origin || "local",
        domain || "N/A",
        duration || "N/A"
      );
    }
  });
})();