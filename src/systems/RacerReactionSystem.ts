import * as THREE from 'three';

export type PlayerReactionType = 'HORN' | 'FLASH' | 'TAUNT' | 'RESPECT';

interface FloatingBubble {
  el: HTMLDivElement;
  worldTarget: THREE.Vector3;
  life: number;
  maxLife: number;
}

const TAUNT_LINES = ['EAT MY DUST!', 'TOO SLOW!', 'SEE YA!', 'HELLCAT POWER!', 'WATCH THIS!'];
const RESPECT_LINES = ['CLEAN LINE!', 'NICE DRIFT!', 'RESPECT!', 'GOOD RUN!'];

const RIVAL_REPLIES: Record<string, string[]> = {
  HORN: ['MOVE IT YOURSELF!', 'NICE HORN, SLOWPOKE!', 'HONK ALL YOU WANT!', 'OH YOU WANT SMOKE?'],
  FLASH: ['CHALLENGE ACCEPTED!', 'BLINDING ME?!', 'BRING IT ON!', 'LET’S RUN IT!'],
  TAUNT: ['KEEP TALKING!', 'WAIT FOR THE NEXT TURN!', 'DON’T GET COCKY!', 'MY TURN!'],
  RESPECT: ['RESPECT, DRIVER!', 'CLEAN RUN!', 'GAME RECOGNIZES GAME!', 'SEE YOU AT THE FINISH!'],
  OVERTAKE: ['HEY! COME BACK HERE!', 'NO WAY!', 'PUSHING NITRO!', 'NOT SO FAST!'],
  RUB: ['WATCH THE PAINT!', 'YOU WANT A FIGHT?!', 'RUBBIN’ IS RACIN’!', 'EASY THERE!'],
  KNOCKDOWN: ['MY BUMPER!!', 'YOU’LL PAY FOR THAT!', 'WRECKED!!', 'NOOO!']
};

/**
 * Interactive Street-Racer Reaction System:
 * - Lets the player Honk, Flash High-Beams, Taunt, or show Respect to nearby AI rivals & traffic.
 * - AI rivals react dynamically in 3D space (screen-projected floating speech bubbles above their cars,
 *   headlight flashes, horn replies, aggressive/competitive speed surges, and traffic lane yields!).
 */
export class RacerReactionSystem {
  private readonly container: HTMLElement | null;
  private readonly bubbles: FloatingBubble[] = [];
  private readonly _proj = new THREE.Vector3();
  private readonly rivalCooldowns = new Map<string, number>();
  private readonly prevPassedState = new Map<string, boolean>();
  private playerFlashTimer = 0;
  private playerActionCooldown = 0;

  constructor() {
    this.container = document.getElementById('racer-bubbles-layer');
  }

  public reset(): void {
    for (const b of this.bubbles) b.el.remove();
    this.bubbles.length = 0;
    this.rivalCooldowns.clear();
    this.prevPassedState.clear();
    this.playerFlashTimer = 0;
    this.playerActionCooldown = 0;
  }

  /**
   * Player triggers HORN, FLASH, TAUNT, or RESPECT toward nearby racers & traffic.
   */
  public triggerPlayerReaction(
    type: PlayerReactionType,
    playerCar: any,
    aiRacers: any[],
    trafficVehicles: any[],
    audioSynth: any
  ): void {
    if (this.playerActionCooldown > 0) return;
    this.playerActionCooldown = 0.45;

    if (type === 'HORN') {
      audioSynth?.playHorn?.(false);
      this.spawnBubble(playerCar.position, 'YOU', 'BEEP BEEP!', 'player');
      // Nearby civilian traffic yields slightly outward when you honk!
      for (const tv of trafficVehicles) {
        if (tv.position.distanceTo(playerCar.position) < 28) {
          const pushSign = tv.laneOffset >= 0 ? 1 : -1;
          tv.laneOffset = THREE.MathUtils.clamp(tv.laneOffset + pushSign * 1.4, -10.5, 10.5);
        }
      }
    } else if (type === 'FLASH') {
      this.playerFlashTimer = 0.55;
      audioSynth?.playCountdownBeep?.(true);
      this.spawnBubble(playerCar.position, 'YOU', 'HIGH-BEAM FLASH!', 'player');
    } else if (type === 'TAUNT') {
      const line = TAUNT_LINES[Math.floor(Math.random() * TAUNT_LINES.length)];
      this.spawnBubble(playerCar.position, 'YOU', line, 'taunt');
    } else if (type === 'RESPECT') {
      const line = RESPECT_LINES[Math.floor(Math.random() * RESPECT_LINES.length)];
      this.spawnBubble(playerCar.position, 'YOU', line, 'respect');
    }

    // Find closest nearby AI rival within 48m and trigger their live reaction!
    let closestAi: any = null;
    let bestDist = 48;
    for (const ai of aiRacers) {
      if (!ai.visual?.root?.visible || ai.wreckedTimer > 0) continue;
      const d = ai.position.distanceTo(playerCar.position);
      if (d < bestDist) {
        bestDist = d;
        closestAi = ai;
      }
    }

    if (closestAi) {
      setTimeout(() => {
        if (!closestAi.visual?.root?.visible) return;
        this.triggerRivalReply(closestAi, type, audioSynth);
        // Rivals get fired up by taunts & headlight flashes -> brief speed surge!
        if (type === 'TAUNT' || type === 'FLASH') {
          closestAi.speed = Math.min(closestAi.baseSpeed + 10, closestAi.speed + 6.5);
        }
      }, 280);
    }
  }

  public triggerRivalEvent(ai: any, eventKey: 'OVERTAKE' | 'RUB' | 'KNOCKDOWN', audioSynth?: any): void {
    const now = performance.now();
    const last = this.rivalCooldowns.get(ai.name) || 0;
    if (eventKey !== 'KNOCKDOWN' && now - last < 4200) return;
    this.rivalCooldowns.set(ai.name, now);
    this.triggerRivalReply(ai, eventKey, audioSynth);
  }

  private triggerRivalReply(ai: any, key: string, audioSynth?: any): void {
    const pool = RIVAL_REPLIES[key] || RIVAL_REPLIES.TAUNT;
    const text = pool[Math.floor(Math.random() * pool.length)];
    const style = key === 'RESPECT' ? 'respect' : (key === 'KNOCKDOWN' ? 'wreck' : 'rival');
    this.spawnBubble(ai.position, ai.name, text, style);
    if (key === 'HORN' || key === 'RUB') {
      audioSynth?.playHorn?.(true);
    }
  }

  private spawnBubble(worldPosRef: THREE.Vector3, speaker: string, text: string, style: string): void {
    if (!this.container) return;
    const el = document.createElement('div');
    el.className = `racer-bubble ${style}`;
    el.innerHTML = `<span class="rb-name">${speaker}</span><span class="rb-text">${text}</span>`;
    this.container.appendChild(el);

    // Cap simultaneous bubbles cleanly
    while (this.bubbles.length >= 4) {
      const old = this.bubbles.shift();
      old?.el.remove();
    }

    this.bubbles.push({
      el,
      worldTarget: worldPosRef,
      life: 2.1,
      maxLife: 2.1
    });
  }

  /**
   * Updates headlight flash animation, detects close player-overtakes on rivals,
   * and projects floating 3D speech bubbles smoothly into screen coordinates.
   */
  public update(dt: number, camera: THREE.Camera, playerCar: any, aiRacers: any[], audioSynth: any): void {
    if (this.playerActionCooldown > 0) this.playerActionCooldown = Math.max(0, this.playerActionCooldown - dt);

    // Animate Player High-Beam Flash!
    if (this.playerFlashTimer > 0) {
      this.playerFlashTimer = Math.max(0, this.playerFlashTimer - dt);
      const pulse = Math.sin(this.playerFlashTimer * 28.0) > 0;
      playerCar.visual?.root?.traverse((obj: any) => {
        if (obj.isSpotLight) obj.intensity = pulse ? 140 : 58;
      });
    }

    // Detect close overtakes so AI rivals react automatically when you blow past them!
    for (const ai of aiRacers) {
      if (!ai.visual?.root?.visible || ai.wreckedTimer > 0) continue;
      const dist = ai.position.distanceTo(playerCar.position);
      const aheadNow = playerCar.totalProgress > ai.totalProgress;
      const wasAhead = this.prevPassedState.get(ai.name) ?? aheadNow;

      if (aheadNow && !wasAhead && dist < 18 && playerCar.speedMph > 60) {
        this.triggerRivalEvent(ai, 'OVERTAKE', audioSynth);
      }
      this.prevPassedState.set(ai.name, aheadNow);
    }

    // Project 3D floating speech bubbles onto screen
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.life -= dt;
      if (b.life <= 0) {
        b.el.remove();
        this.bubbles.splice(i, 1);
        continue;
      }

      this._proj.copy(b.worldTarget);
      this._proj.y += 2.35;
      this._proj.project(camera);

      // Hide if behind camera
      if (this._proj.z > 1.0) {
        b.el.style.opacity = '0';
        continue;
      }

      const sx = Math.max(90, Math.min(w - 90, (this._proj.x * 0.5 + 0.5) * w));
      const sy = Math.max(70, Math.min(h - 140, (-this._proj.y * 0.5 + 0.5) * h));
      const fade = Math.min(1, b.life / 0.4);

      b.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      b.el.style.opacity = String(fade);
    }
  }
}
