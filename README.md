# Mason Wooldridge — Computer Science Student + Developer Portfolio

A cinematic, responsive portfolio that presents my education, AI engineering at SVN Stone, enterprise software experience at Valvoline, and personal projects.

## What it demonstrates

- A raw WebGL2 "taffy planet" hero: a 128×128 mesh warped by gaussian grabs (up to four pointers), released on a damped spring, with sphere shading from equirectangular planet textures and a heat glow the longer it is stretched
- Let go and the planet becomes the next one (Earth, Mars, Jupiter, Neptune, Venus, Saturn)
- Light and dark themes, remembered between visits
- Responsive layouts designed for desktop and mobile
- Motion that respects `prefers-reduced-motion`
- Accessible navigation, labels, forms, and external-link behavior

## Technical stack

- HTML5, CSS3, JavaScript (ES modules, no build step)
- WebGL2 / GLSL

The hero interaction is adapted from the Otis build in the Scrolltide AI Studio skill.

## Run locally

No build step is required. Start any static file server from the project root, for example:

```bash
python3 -m http.server 4180
```

Then open `http://127.0.0.1:4180`.

## Featured work

- StatSplice, a published sports draft game
- StudyingMadeEasy, a retrieval-augmented AI study platform
- Pyraminx Search Lab, a C++ search algorithm visualizer
- StackSynergy, a trading card collection and deck-building tool

## Links

- [Portfolio](https://masonwooldridge.github.io/)
- [LinkedIn](https://www.linkedin.com/in/mason-wooldridge)
- [GitHub](https://github.com/masonwooldridge)

Planet textures: Solar System Scope, licensed under CC BY 4.0.
