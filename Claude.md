PROJECT: Text to 3D
A website where I describe something in plain English and get a
blocky 3D model, built from simple pieces, that I can rotate, edit
and download.
Goal: gain experience and add it to my GitHub.

DECISIONS
- Runs locally only, no deployment
- Costs nothing to run: free tools and free tiers only
- Backend: Python, FastAPI
- Frontend: React, Vite, TypeScript, Three.js
- AI: Gemini API free tier, key kept in backend/.env, never on GitHub
- The AI returns a JSON list of pieces. My Python code checks it and
  my Three.js code draws it. Never run AI-generated code.
- No database or login in version 1
- Units: meters
- Simple pieces only: boxes and cylinders

STEPS
1. Fixed 3D model (black SUV) drawn from a JSON file, no AI
2. Backend sends and checks the JSON
3. AI turns a sentence into a model
4. Follow-up edits ("make the wheels bigger") and click-to-edit
   pieces
5. Stitch design, GLB and STL downloads, tests, README, demo video
Current step: 5 (part 1, the Stitch design, attached pieces, the Reset button, and part 2, GLB and STL downloads, are done; the README and demo video are next)

HOW TO WORK WITH ME
- One step at a time; don't start the next until I say so
- Small, targeted edits with precise explanations; no big refactors
- I write the code with Claude Code. Here, help me plan, write
  prompts, understand the code and fix errors.
- Explain new ideas simply, with an example