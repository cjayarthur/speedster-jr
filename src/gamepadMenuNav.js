/**
 * Full Bluetooth / USB Gamepad Menu Navigation & Selection System:
 * - Navigate all 5 Map Cards & Start Race / Free Roam buttons with D-Pad or Left Stick
 * - Confirm selections with A / Cross (or Start)
 * - Navigate Finish Screen (Race Again / Main Menu)
 * - Visual glowing focus ring (.gp-focus) on the currently highlighted UI element
 */
export class GamepadMenuNavigator {
  constructor() {
    this.menuRow = 0;      // 0 = 5-Map Grid, 1 = Mode Buttons
    this.mapIndex = 0;     // 0..4
    this.modeBtnIndex = 0; // 0 = Start Race, 1 = Free Roam
    this.finishIndex = 0;  // 0 = Race Again, 1 = Main Menu
    this.lastFocusedEl = null;
  }

  clearFocus() {
    if (this.lastFocusedEl) {
      this.lastFocusedEl.classList.remove('gp-focus');
      this.lastFocusedEl = null;
    }
  }

  setFocusEl(el) {
    if (this.lastFocusedEl === el) return;
    this.clearFocus();
    if (el) {
      el.classList.add('gp-focus');
      el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      this.lastFocusedEl = el;
    }
  }

  update(gameState, input, isGamepadConnected) {
    if (!isGamepadConnected || (gameState !== 'menu' && gameState !== 'finished')) {
      this.clearFocus();
      return;
    }

    if (gameState === 'menu') {
      const mapCards = Array.from(document.querySelectorAll('#map-selector-grid .map-card'));
      const modeBtns = [
        document.getElementById('btn-start-race'),
        document.getElementById('btn-start-demo'),
        document.getElementById('btn-start-freeroam')
      ].filter(Boolean);

      if (input.uiDown && this.menuRow === 0) {
        this.menuRow = 1;
      } else if (input.uiUp && this.menuRow === 1) {
        this.menuRow = 0;
      }

      if (this.menuRow === 0 && mapCards.length > 0) {
        if (input.uiLeft) {
          this.mapIndex = (this.mapIndex - 1 + mapCards.length) % mapCards.length;
          mapCards[this.mapIndex].click(); // Live-preview map immediately!
        } else if (input.uiRight) {
          this.mapIndex = (this.mapIndex + 1) % mapCards.length;
          mapCards[this.mapIndex].click();
        }
        const focused = mapCards[this.mapIndex];
        this.setFocusEl(focused);

        if (input.uiConfirm) {
          focused.click();
          this.menuRow = 1; // Jump cleanly to START STREET RACE!
          this.modeBtnIndex = 0;
          this.setFocusEl(modeBtns[0]);
        }
      } else if (this.menuRow === 1 && modeBtns.length > 0) {
        if (input.uiLeft || input.uiRight) {
          this.modeBtnIndex = (this.modeBtnIndex + 1) % modeBtns.length;
        }
        const focused = modeBtns[this.modeBtnIndex];
        this.setFocusEl(focused);

        if (input.uiConfirm) {
          focused.click();
        }
      }
    } else if (gameState === 'finished') {
      const finishBtns = [
        document.getElementById('btn-race-again'),
        document.getElementById('btn-to-menu')
      ].filter(Boolean);

      if (input.uiLeft || input.uiRight) {
        this.finishIndex = (this.finishIndex + 1) % finishBtns.length;
      }
      const focused = finishBtns[this.finishIndex];
      this.setFocusEl(focused);

      if (input.uiConfirm && focused) {
        focused.click();
      }
    }
  }
}
