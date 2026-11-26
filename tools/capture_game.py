"""Render real frames of the game with its own drawing code (SDL dummy driver).

Usage: python capture.py <sumo_dir> <out_dir>
SUMO_DATA_DIR must point to a temporary folder so no user data is touched.
"""
import os
import random
import sys

os.environ["SDL_VIDEODRIVER"] = "dummy"
sumo_dir, out_dir = sys.argv[1], sys.argv[2]
assert "SUMO_DATA_DIR" in os.environ, "set SUMO_DATA_DIR to a temp dir"
sys.path.insert(0, sumo_dir)
os.chdir(sumo_dir)
os.makedirs(out_dir, exist_ok=True)

import pygame  # noqa: E402
import jogo  # noqa: E402
import visuais as V  # noqa: E402

pygame.init()
window = pygame.display.set_mode((jogo.WIDTH, jogo.HEIGHT))
clock = pygame.time.Clock()
game = jogo.Game(window)


def frame():
    pygame.event.pump()
    game.update()
    game.draw()
    game.present()
    clock.tick(60)


def frames_for(ms):
    end = pygame.time.get_ticks() + ms
    while pygame.time.get_ticks() < end:
        frame()


def save(name):
    pygame.image.save(game.screen, os.path.join(out_dir, name))
    print("saved", name, game.state)


# 1) training screen mid-run, then finished
saved_mid = False
while game.training_busy:
    frame()
    step = game.training["step"]
    if not saved_mid and 90 <= step <= 170:
        save("training.png")
        saved_mid = True
frames_for(400)
save("training-done.png")
if not saved_mid:
    print("WARNING: training too fast for mid-run capture")

# 2) menu
game.on_button("Menu")
frames_for(1800)
save("menu.png")


def play_until(player, wanted_ai, seed_start):
    """Start matches and re-sample the AI decision (same context, new RNG seed)
    until the model's sampled move equals wanted_ai; then play `player`."""
    seed = seed_start
    while True:
        game.rng = random.Random(seed)
        seed += 1
        game.enter_choosing()
        if game.ai_action == wanted_ai:
            game.on_choose(player)
            return seed


# 3) round waiting for choice (after a few rounds so history and lives show)
game.on_button("Lutar")
frames_for(1200)
seed = 100
for player, ai in (("ataque", "defesa"), ("defesa", "agarrao"), ("agarrao", "ataque")):
    seed = play_until(player, ai, seed)
    frames_for(1800)
    if game.state is jogo.State.REVEAL:
        game.finish_reveal()
frames_for(900)
save("round.png")

# 4) three decisive moves by the player
shots = {"attack.png": ("ataque", "agarrao"),
         "defense.png": ("defesa", "ataque"),
         "grab.png": ("agarrao", "defesa")}
for name, (player, ai) in shots.items():
    if game.state is not jogo.State.CHOOSING:
        game.new_match()
        frames_for(800)
    seed = play_until(player, ai, seed)
    info = game.combo
    target = min((info.hit or V.CONTACT) + info.hitstop + 260, V.REVEAL_MS - 60)
    frames_for(target)
    save(name)
    frames_for(V.REVEAL_MS)
    game.finish_reveal()
    frames_for(300)

# 5) match over: play randomly to the end
rng = random.Random(3)
while game.state is not jogo.State.MATCH_OVER:
    if game.state is jogo.State.CHOOSING:
        game.on_choose(rng.choice(jogo.ACTIONS))
    elif game.state is jogo.State.REVEAL:
        game.finish_reveal()
    frame()
frames_for(1200)
save("match-over.png")
pygame.quit()
