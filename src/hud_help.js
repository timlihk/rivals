// The controls help screen: one table built from src/help_data.js, keyboard + mouse in the middle column and
// the iPad controls on the right. 16 px text (nothing below 15 px), drag-scrollable, and it swallows its own
// touch events so the game's look drag and its document-level touchmove guard cannot eat the scroll.
import { HELP_SECTIONS, HELP_NOTES } from './help_data.js';
import { tx, onLang } from './menu_text.js';
import { formatHelpRowKeys } from './keybind_hints.js';

const MIN_PX = 15; // nothing in this screen is drawn smaller than this (readability on a standard iPad)

// key: a text key (src/text_help.js), so the cell follows a language switch
function cell(tag, cls, key) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return key != null ? tx(e, key) : e;
}

export class HelpView {
  /**
   * @param {object} game the game (unused for now; kept so the view can report settings later)
   */
  constructor(game) {
    this.game = game;
    this.el = document.getElementById('help');
    this.open_ = false;
    if (!this.el) return;
    this._build();
    onLang(() => this.refresh()); // the key cells are sentences built from the bindings
    // a drag inside the card scrolls the card: keep the events away from the game's handlers
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel', 'pointerdown']) {
      this.el.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
    }
    this.el.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.stopPropagation(); this.close(); }
      if (e.key === 'Tab') { e.preventDefault(); document.getElementById('helpClose').focus(); }
    });
    this.el.addEventListener('click', (e) => { if (e.target === this.el) this.close(); });
  }

  get isOpen() { return this.open_; }

  show(v) { this.open_ = !!v; if (this.el) this.el.classList.toggle('hidden', !v); }

  // the table and notes, for the start screen's side panel (src/hud.js); open() takes them back
  get parts() { return [this.grid, this.notes]; }

  open() {
    this.opener = document.activeElement;
    this.refresh(this.game?.keybinds || this.game?.input?.bindings);
    if (this.grid && this.grid.parentNode !== this.card) this.card.append(this.grid, this.notes);
    this.show(true);
    document.getElementById('helpCard').scrollTop = 0;
    document.getElementById('helpClose').focus({ preventScroll: true });
  }

  refresh(bindings) {
    if (!this._kbCells) return;
    const b = bindings || this.game?.keybinds || this.game?.input?.bindings;
    for (const [el, row] of this._kbCells) el.textContent = formatHelpRowKeys(row, b);
  }

  close() {
    this.show(false);
    this.opener?.focus({ preventScroll: true });
  }

  _build() {
    const card = cell('div', 'helpCard');
    card.id = 'helpCard';
    card.style.fontSize = MIN_PX + 'px';

    const top = cell('div', 'helpTop');
    top.appendChild(cell('h2', null, 'help.title'));
    const close = cell('button', 'ghost', 'help.close');
    close.id = 'helpClose';
    close.addEventListener('click', () => this.close());
    top.appendChild(close);
    card.appendChild(top);

    const grid = cell('div', 'helpGrid');
    grid.appendChild(cell('div', 'helpHead', 'help.action'));
    grid.appendChild(cell('div', 'helpHead', 'help.kb'));
    grid.appendChild(cell('div', 'helpHead', 'help.touch'));
    this._kbCells = [];
    const binds = this.game?.keybinds || this.game?.input?.bindings;
    for (const section of HELP_SECTIONS) {
      grid.appendChild(cell('div', 'helpSec', 'help.sec.' + section.title));
      for (const row of section.rows) {
        grid.appendChild(cell('div', 'helpCell helpAct', 'help.' + row.label));
        const kb = cell('div', 'helpCell helpKb'); // the bound keys, in the page's language (src/keybind_hints.js)
        kb.textContent = formatHelpRowKeys(row, binds);
        this._kbCells.push([kb, row]);
        grid.appendChild(kb);
        grid.appendChild(cell('div', 'helpCell helpTouch', 'help.' + row.label + '.touch'));
      }
    }
    card.appendChild(grid);

    const notes = cell('div', 'helpNote');
    for (const [what] of HELP_NOTES) {
      const p = cell('div', 'helpNoteRow');
      p.appendChild(cell('b', null, 'help.note.' + what));
      p.appendChild(cell('span', null, 'help.colon'));
      p.appendChild(cell('span', null, 'help.note.' + what + '.text'));
      notes.appendChild(p);
    }
    card.appendChild(notes);
    Object.assign(this, { card, grid, notes });

    this.el.replaceChildren(card);
  }
}
