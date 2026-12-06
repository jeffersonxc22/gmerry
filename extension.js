// GMerry: gaps e tiling automático (BTree do Krohnkite) no GNOME, em duas partes:
//
// 1. A área de trabalho encolhe o gap (chave `gap`) de cada lado. Faixas
//    invisíveis reservam espaço (struts) além do que a barra e a dock já
//    reservam, então a área útil de cada monitor já vem com a folga de fora,
//    inclusive no maximizar nativo.
// 2. Tiling: as janelas comuns de cada área de trabalho e monitor são repartidas
//    pela regra de btree.js, com o gap entre elas, e deslizam ao lugar novo.
//    O atalho da chave `toggle-tiling` (Super+T) e o interruptor do indicador
//    na barra ligam e desligam até o fim da sessão; ligado,
//    Super+Esquerda/Direita (toggle-tiled-left/right) trocam a
//    janela em foco com a anterior/próxima da ordem. Desligado, os dois voltam
//    a ser as metades nativas do GNOME. Ligado, Super+F (toggle-maximized)
//    alterna o Monocle do grupo: todas as janelas ocupam a área útil inteira;
//    numa janela maximizada de verdade, ele só a desmaximiza.
//
// API interna do Shell (conferida no GNOME 51): LayoutManager._updateRegions,
// _queueUpdateRegions e _trackedActors (parte 1) e o campo
// LayoutManager._startingUp (parte 2, para não mover nada durante o início).
// Specs: docs/designs/tiling-btree-gnome.md e docs/designs/gmerry.md.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import {Extension, InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {btreeRects} from './btree.js';

const KEYS = ['gap', 'animation-duration', 'tile-on-startup', 'toggle-tiling'];
const ANIMATE_SCALE = true; // false: só desliza a posição (plano B da spec)
const SETTLE_DELAY = 500; // ms
const BOUNCE_MAX = 6; // trocas de monitor da mesma janela...
const BOUNCE_WINDOW = 2e6; // ...neste intervalo (µs) antes de a trava agir
// No primeiro bloqueio depois do login o Shell desliga e religa a extensão
// (rebase das que saem do modo user); ordem, Monocle e ligado/desligado
// atravessam esse disable/enable aqui. Num login novo o módulo recarrega vazio.
let kept = null;
const SWAP = {'toggle-tiled-left': -1, 'toggle-tiled-right': 1};
const SIDES = ['top', 'bottom', 'left', 'right'];

// Em que lado do monitor um retângulo reserva espaço: as mesmas regras de
// LayoutManager._updateRegions, para somar o gap ao que já está reservado.
function strutSide(m, x1, y1, x2, y2) {
    const [mx2, my2] = [m.x + m.width, m.y + m.height];
    if (x1 <= m.x && x2 >= mx2)
        return y1 <= m.y ? 'top' : y2 >= my2 ? 'bottom' : null;
    if (y1 <= m.y && y2 >= my2)
        return x1 <= m.x ? 'left' : x2 >= mx2 ? 'right' : null;
    return x1 <= m.x ? 'left' : y1 <= m.y ? 'top' : x2 >= mx2 ? 'right' : y2 >= my2 ? 'bottom' : null;
}

// Inclui a meia maximização das metades nativas (só na vertical).
const maximized = win => win.maximized_horizontally || win.maximized_vertically;
// Em todas as áreas sem escolha do usuário: pedido pelo app, ou monitor não
// primário com workspaces-only-on-primary (o Mutter a põe em todas as áreas).
const allAreas = win => win.is_always_on_all_workspaces() ||
    (Meta.prefs_get_workspaces_only_on_primary() && !win.is_on_primary_monitor());
const same = (a, b) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

// Todo tratador passa por aqui: uma exceção vai para o log e deixa as janelas
// onde estão.
function guard(fn) {
    try {
        fn();
    } catch (e) {
        console.error('gmerry:', e);
    }
}

export default class GMerry extends Extension {
    enable() {
        const settings = this.getSettings();
        // Ler uma chave ausente de um schema compilado velho aborta o Shell (no
        // Wayland, a sessão); um erro de JavaScript só põe a extensão em erro.
        const missing = KEYS.filter(key => !settings.settings_schema.has_key(key));
        if (missing.length)
            throw new Error(`gmerry: schema compilado sem ${missing.join(', ')}; rode o install.sh`);
        this._settings = settings;
        this._strips = []; // por monitor: {top, bottom, left, right}

        // As faixas são reposicionadas logo antes de o Shell recalcular os
        // struts, o que ele faz a cada mudança da barra, da dock ou dos monitores.
        const sync = () => this._syncStrips();
        this._injections = new InjectionManager();
        this._injections.overrideMethod(Main.layoutManager.constructor.prototype, '_updateRegions',
            original => function (...args) {
                // Um erro nas faixas não pode impedir o cálculo do próprio Shell.
                guard(sync);
                return original.apply(this, args);
            });
        Main.layoutManager._queueUpdateRegions();
        settings.connectObject('changed::gap', () => {
            Main.layoutManager._queueUpdateRegions();
            this._schedule();
        }, this);

        // Estado só em memória, por número de criação da janela (inteiro), para
        // não prender a janela fechada.
        this._order = kept?.order ?? new Map(); // seq -> número de ordem (troca de lugar)
        this._drawn = new Set(); // seq das janelas que já desenharam
        this._requested = new Map(); // seq -> último retângulo pedido
        this._pending = new Map(); // seq -> onde aparecia antes do pedido (null: não animar)
        this._fresh = new Set(); // seq das janelas que o Shell está animando
        this._animated = new Set(); // atores com animação nossa em curso
        this._monocle = kept?.monocle ?? new Set(); // chaves dos grupos em Monocle; sobrevive ao Super+T
        this._bounces = new Map(); // seq -> {since, n}: trocas de monitor recentes
        this._last = new Map(); // seq -> retângulo onde a janela foi posta por último
        this._jumped = new Map(); // seq -> de onde a janela veio ao trocar de monitor
        this._grabbed = null;
        this._later = 0;
        this._settle = 0;
        this._on = false;

        this._addIndicator();
        // Fora de _setTiling: o ícone acompanha a janela maximizada também com o
        // tiling desligado. Dono é o indicador: some com ele no disable.
        this._focus = global.display.focus_window;
        this._prevFocus = null;
        this._focusAt = 0;
        this._full = this._announce = false;
        global.display.connectObject('notify::focus-window', () => guard(() => {
            // Histórico curto do foco: _follow precisa saber quem tinha o foco ao ser movida.
            this._prevFocus = this._focus;
            this._focus = global.display.focus_window;
            this._focusAt = GLib.get_monotonic_time();
            this._syncIcon();
        }), this._indicator);
        // Maximizar e restaurar passam por aqui; a troca de foco não avisa.
        global.window_manager.connectObject('size-changed', () => guard(() => this._syncIcon(true)), this._indicator);
        this._syncIcon();
        Main.wm.addKeybinding('toggle-tiling', settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT, Shell.ActionMode.NORMAL,
            () => guard(() => this._toggle(!this._on)));
        const on = kept?.on ?? settings.get_boolean('tile-on-startup');
        kept = null;
        if (!on)
            return;
        // Dono é a extensão: se o usuário ligar e desligar antes do fim do
        // início, o _setTiling(false) desfaz esta escuta e o desligado vale.
        if (Main.layoutManager._startingUp)
            Main.layoutManager.connectObject('startup-complete', () => guard(() => this._setTiling(true)), this);
        else
            this._setTiling(true);
    }

    disable() {
        Main.wm.removeKeybinding('toggle-tiling');
        Main.layoutManager.disconnectObject(this);
        // Destruir o indicador também desfaz a escuta de bloqueio, que é dele.
        this._indicator.destroy();
        this._indicator = this._switch = this._icon = this._tiledIcon = this._monocleIcon = this._focus = this._prevFocus = null;
        kept = {order: this._order, monocle: this._monocle, on: this._on};
        this._setTiling(false);
        this._settings.disconnectObject(this);
        this._settings = null;
        this._order = this._drawn = this._requested = this._pending = this._fresh = this._animated = this._monocle = this._bounces = this._last = this._jumped = null;
        this._injections.clear();
        this._injections = null;
        this._destroyStrips(); // removeChrome já pede o recálculo dos struts
    }

    _addIndicator() {
        this._indicator = new PanelMenu.Button(0, this.metadata.name);
        const icon = name => Gio.FileIcon.new(this.dir.get_child(`icons/${name}.svg`));
        this._tiledIcon = icon('gmerry-symbolic');
        this._monocleIcon = icon('gmerry-monocle-symbolic');
        this._icon = new St.Icon({gicon: this._tiledIcon, style_class: 'system-status-icon', opacity: 128});
        this._indicator.add_child(this._icon);
        this._switch = new PopupMenu.PopupSwitchMenuItem('Tiling', false);
        this._switch.connect('toggled', (_item, state) => guard(() => this._toggle(state)));
        this._indicator.menu.addMenuItem(this._switch);
        this._indicator.menu.addAction('Preferências', () => this.openPreferences());
        // O Shell não esconde na tela de bloqueio o que a extensão põe na barra.
        // Dono é o indicador: _setTiling(false) desconecta o que é da extensão.
        const syncLock = () => {
            const locked = Main.sessionMode.isLocked;
            if (locked)
                this._indicator.menu.close();
            this._indicator.container.visible = !locked;
        };
        Main.sessionMode.connectObject('updated', syncLock, this._indicator);
        Main.panel.addToStatusArea(this.uuid, this._indicator);
        syncLock();
    }

    // Vela inteira: a janela em foco ocupa a área toda (maximizada de verdade ou,
    // com o tiling ligado, Monocle do grupo). Sem indicador (disable), nada.
    _syncIcon(announce = false) {
        if (!this._icon)
            return;
        announce ||= this._announce;
        this._announce = false;
        const win = global.display.focus_window;
        // _key só em janela elegível: a de fora pode não ter área de trabalho.
        const full = !!win && (maximized(win) || (this._on && this._eligible(win) && this._monocle.has(this._key(win))));
        this._icon.gicon = full ? this._monocleIcon : this._tiledIcon;
        this._icon.opacity = this._on ? 255 : 128;
        if (announce && this._on && full !== this._full)
            Main.osdWindowManager.showAll(full ? this._monocleIcon : this._tiledIcon, full ? 'Monocle' : 'Tiling');
        this._full = full;
    }

    // A janela em foco mandada a outra área de trabalho leva o usuário junto.
    // Na visão geral não: lá o usuário arrasta janelas entre áreas sem sair dela.
    _follow(win) {
        const recent = win === this._prevFocus && GLib.get_monotonic_time() - this._focusAt < 500000;
        const workspace = win.get_workspace();
        if ((win === this._focus || recent) && workspace && !workspace.active && !Main.overview.visible) {
            // Como o Shell faz ao levar a janela: ela fica parada enquanto as áreas deslizam.
            Main.wm._workspaceAnimation.movingWindow = win;
            workspace.activate_with_focus(win, global.get_current_time());
        }
    }

    // Atalho e interruptor: bloqueada, nada muda, mesmo que a barra apareça.
    _toggle(on) {
        if (Main.sessionMode.isLocked) {
            this._switch.setToggleState(this._on);
            return;
        }
        this._setTiling(on);
        Main.osdWindowManager.showAll(this._tiledIcon, this._on ? 'Tiling ligado' : 'Tiling desligado');
    }

    _destroyStrips() {
        for (const strips of this._strips) {
            for (const actor of Object.values(strips)) {
                Main.layoutManager.removeChrome(actor);
                actor.destroy();
            }
        }
        this._strips = [];
    }

    _syncStrips() {
        const lm = Main.layoutManager;
        const monitors = lm.monitors;
        if (this._strips.length !== monitors.length) {
            this._destroyStrips();
            this._strips = monitors.map(() => Object.fromEntries(SIDES.map(side => {
                const actor = new Clutter.Actor({reactive: false});
                lm.addChrome(actor, {affectsStruts: true});
                return [side, actor];
            })));
        }
        const mine = new Set(this._strips.flatMap(strips => Object.values(strips)));

        // Quanto os outros (barra, dock) já reservam em cada lado de cada monitor.
        const insets = monitors.map(() => ({top: 0, bottom: 0, left: 0, right: 0}));
        for (const {actor, affectsStruts} of lm._trackedActors ?? []) {
            if (!affectsStruts || mine.has(actor))
                continue;
            const m = lm.findMonitorForActor(actor);
            if (!m)
                continue;
            const [x, y] = actor.get_transformed_position().map(Math.round);
            const [w, h] = actor.get_transformed_size().map(Math.round);
            const side = strutSide(m, x, y, x + w, y + h);
            if (!side)
                continue;
            const size = {top: y + h - m.y, bottom: m.y + m.height - y, left: x + w - m.x, right: m.x + m.width - x}[side];
            insets[m.index][side] = Math.max(insets[m.index][side], size);
        }

        const gap = this._settings.get_int('gap');
        monitors.forEach((m, i) => {
            const t = Object.fromEntries(SIDES.map(side => [side, insets[i][side] + gap]));
            const set = (side, x, y, w, h) => {
                this._strips[i][side].set_position(x, y);
                this._strips[i][side].set_size(w, h);
            };
            set('top', m.x, m.y, m.width, t.top);
            set('bottom', m.x, m.y + m.height - t.bottom, m.width, t.bottom);
            set('left', m.x, m.y, t.left, m.height);
            set('right', m.x + m.width - t.right, m.y, t.right, m.height);
        });
    }

    _setTiling(on) {
        if (on === this._on)
            return;
        this._on = on;
        this._switch?.setToggleState(on);
        this._syncIcon();
        const schedule = () => this._schedule();
        // Desbloqueio, retomada e hotplug mudam monitores e área útil em rajada
        // (a dock, extensão só do modo user, volta alguns quadros depois); repartir
        // no meio pede janelas altas demais, que o Mutter empurra para o monitor
        // vizinho. Reparte uma vez só, SETTLE_DELAY depois do último evento.
        // shortcut: espera fixa (a Dhruva volta em ~30 ms medidos); se uma dock demorar mais, esperar a área útil assentar
        const settle = () => {
            if (this._later)
                global.compositor.get_laters().remove(this._later);
            if (this._settle)
                GLib.source_remove(this._settle);
            this._later = 0;
            this._jumped.clear(); // na rajada a origem pode ser de um monitor que sumiu
            this._settle = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SETTLE_DELAY, () => {
                this._settle = 0;
                schedule();
                return GLib.SOURCE_REMOVE;
            });
        };
        if (on) {
            for (const [name, step] of Object.entries(SWAP))
                Meta.keybindings_set_custom_handler(name, (_display, win) => guard(() => this._swap(win, step)));
            Meta.keybindings_set_custom_handler('toggle-maximized', (_display, win) => guard(() => this._toggleMonocle(win)));
            global.display.connectObject(
                'window-created', (_display, win) => guard(() => {
                    // shortcut: log temporário do bug das janelas novas, remover depois de medir
                    console.log(`gmerry-diag: window-created ${win.get_stable_sequence()} ${win.get_wm_class()} ${win.get_monitor()}`);
                    this._track(win, false);
                }),
                'grab-op-begin', (_display, win) => {
                    this._grabbed = win;
                    if (win)
                        this._pending.delete(win.get_stable_sequence());
                },
                // Sozinho (janela levada a outro monitor) reparte na hora; na rajada, _schedule espera o settle.
                'window-entered-monitor', (_display, _monitor, win) => {
                    if (win === this._grabbed || this._bounced(win))
                        return;
                    // O Mutter teleporta a janela para o outro monitor: a animação parte de onde ela estava.
                    const seq = win.get_stable_sequence();
                    if (this._last.has(seq))
                        this._jumped.set(seq, this._last.get(seq));
                    schedule();
                },
                // Super+arrastar chega como MOVING_UNCONSTRAINED.
                'grab-op-end', (_display, _win, op) => {
                    const win = this._grabbed;
                    this._grabbed = null;
                    if (win && [Meta.GrabOp.MOVING, Meta.GrabOp.MOVING_UNCONSTRAINED].includes(op))
                        guard(() => this._drop(win));
                    schedule();
                },
                'workareas-changed', settle, this);
            Main.layoutManager.connectObject('monitors-changed', settle, this);
            Main.sessionMode.connectObject('updated', settle, this);
            // As janelas que já existem contam como desenhadas; a ordem das que
            // fecharam com o tiling desligado é descartada.
            const alive = new Set();
            for (const win of global.display.list_all_windows()) {
                this._track(win, true);
                alive.add(win.get_stable_sequence());
            }
            this._syncIcon(); // de novo: _eligible só vale depois do _track
            for (const seq of this._order.keys()) {
                if (!alive.has(seq))
                    this._order.delete(seq);
            }
            schedule();
            return;
        }
        for (const name of [...Object.keys(SWAP), 'toggle-maximized'])
            Meta.keybindings_set_custom_handler(name, null); // devolve ao Mutter
        if (this._later)
            global.compositor.get_laters().remove(this._later);
        if (this._settle)
            GLib.source_remove(this._settle);
        this._later = this._settle = 0;
        global.display.disconnectObject(this);
        Main.layoutManager.disconnectObject(this);
        Main.sessionMode.disconnectObject(this);
        for (const win of global.display.list_all_windows()) {
            win.disconnectObject(this);
            win.get_compositor_private()?.disconnectObject(this);
        }
        // Nenhuma janela pode ficar desenhada num lugar e recebendo cliques em outro.
        for (const actor of this._animated) {
            actor.remove_all_transitions();
            actor.set_scale(1, 1);
            actor.set_translation(0, 0, 0);
        }
        this._animated.clear();
        this._drawn.clear();
        this._requested.clear();
        this._pending.clear();
        this._fresh.clear();
        this._bounces.clear();
        this._last.clear();
        this._jumped.clear();
        this._grabbed = null;
    }

    // Trava de pingue-pongue: um app maior que a vaga é empurrado pelo Mutter
    // para o monitor vizinho, o que reparte e pode empurrá-lo de volta, sem fim.
    // Passado o limite, a troca de monitor dele deixa de repartir.
    _bounced(win) {
        const seq = win.get_stable_sequence();
        const now = GLib.get_monotonic_time();
        const b = this._bounces.get(seq);
        if (b && now - b.since < BOUNCE_WINDOW)
            return ++b.n > BOUNCE_MAX;
        this._bounces.set(seq, {since: now, n: 1});
        return false;
    }

    _track(win, drawn) {
        const seq = win.get_stable_sequence();
        const schedule = () => this._schedule();
        // Restaurada, desmaximizada ou fora da tela cheia: o Shell anima essa
        // janela, então o próximo retângulo dela vai sem animação nossa.
        const fresh = (restored, announce = false) => {
            this._announce ||= announce; // no Wayland o size-changed chega depois do _relayout
            if (restored)
                this._fresh.add(seq);
            schedule();
        };
        win.connectObject(
            'unmanaging', () => guard(() => this._untrack(win)),
            'size-changed', () => guard(() => this._moved(win)),
            'position-changed', () => guard(() => this._moved(win)),
            'workspace-changed', () => { guard(() => this._follow(win)); schedule(); },
            'notify::minimized', () => fresh(!win.minimized),
            'notify::fullscreen', () => fresh(!win.is_fullscreen()),
            'notify::maximized-horizontally', () => fresh(!win.maximized_horizontally, true),
            'notify::maximized-vertically', () => fresh(!win.maximized_vertically, true),
            this);
        if (drawn) {
            this._drawn.add(seq);
            return;
        }
        // Nunca pedir tamanho a uma janela que ainda não desenhou.
        const actor = win.get_compositor_private();
        actor.connectObject('first-frame', () => {
            // shortcut: log temporário do bug das janelas novas, remover depois de medir
            console.log(`gmerry-diag: first-frame ${seq} ${win.get_wm_class()} ${win.get_monitor()}`);
            actor.disconnectObject(this);
            // Aberta maximizada: entra na divisão. A maximizada depois pelo
            // usuário não passa por aqui.
            if (maximized(win))
                win.unmaximize();
            this._drawn.add(seq);
            this._fresh.add(seq); // o Shell anima a abertura
            schedule();
        }, this);
    }

    _untrack(win) {
        const seq = win.get_stable_sequence();
        const actor = win.get_compositor_private();
        win.disconnectObject(this);
        actor?.disconnectObject(this);
        this._animated.delete(actor);
        for (const state of [this._order, this._drawn, this._requested, this._pending, this._fresh, this._bounces, this._last, this._jumped])
            state.delete(seq);
        if (this._grabbed === win)
            this._grabbed = null;
        this._schedule();
    }

    _schedule() {
        // Bloqueada, a dock some e a área útil muda; repartir aí moveria todas
        // as janelas duas vezes a cada bloqueio.
        if (!this._on || this._later || this._settle || Main.sessionMode.isLocked)
            return;
        this._later = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            this._later = 0; // depois de um erro, só o próximo evento tenta de novo
            guard(() => this._relayout());
            return false;
        });
    }

    _eligible(win) {
        return win.get_window_type() === Meta.WindowType.NORMAL &&
            !win.get_transient_for() &&
            // allows_resize() é falso em toda janela maximizada, que fica no grupo.
            (win.allows_resize() || maximized(win)) &&
            !win.is_skip_taskbar() &&
            !win.minimized &&
            !win.is_fullscreen() &&
            (allAreas(win) || win.get_workspace()) &&
            // Fixada pelo usuário em todas as áreas: fica solta.
            (allAreas(win) || !win.is_on_all_workspaces()) &&
            this._drawn.has(win.get_stable_sequence());
    }

    _rank(win) {
        const seq = win.get_stable_sequence();
        return this._order.get(seq) ?? seq;
    }

    // Grupos por (área de trabalho, monitor), cada um em ordem; a chave vem da
    // própria janela, então trocar de monitor não deixa estado velho.
    _groups() {
        const groups = new Map();
        for (const win of global.display.list_all_windows()) {
            if (!this._eligible(win))
                continue;
            const key = this._key(win);
            if (!groups.has(key))
                groups.set(key, []);
            groups.get(key).push(win);
        }
        for (const wins of groups.values())
            wins.sort((a, b) => this._rank(a) - this._rank(b));
        return groups;
    }

    _key(win) {
        const ws = allAreas(win) ? 'all' : win.get_workspace().index();
        return `${ws}:${win.get_monitor()}`;
    }

    _relayout() {
        // Todos os retângulos antes do primeiro pedido: um erro aqui não deixa
        // a divisão pela metade.
        const plan = [];
        const gap = this._settings.get_int('gap');
        for (const [key, wins] of this._groups()) {
            const a = wins[0].get_work_area_current_monitor();
            const area = {x: a.x, y: a.y, width: a.width, height: a.height};
            const rects = this._monocle.has(key) ? wins.map(() => area) : btreeRects(wins.length, area, gap);
            rects.forEach((rect, i) => plan.push([wins[i], rect]));
        }
        for (const [win, rect] of plan)
            this._place(win, rect);
        this._fresh.clear();
        this._syncIcon();
    }

    _place(win, rect) {
        const seq = win.get_stable_sequence();
        const frame = win.get_frame_rect();
        const last = this._requested.get(seq);
        const jumped = this._jumped.get(seq);
        this._jumped.delete(seq);
        this._last.set(seq, rect);
        // Maximizada guarda o lugar por baixo; um app que recusou o tamanho não
        // recebe o mesmo pedido de novo enquanto continuar onde foi posto.
        // Com outro pedido ainda em curso, a moldura atual não basta: o pedido velho
        // chegaria depois e, maior que a área útil, o Mutter empurra a janela de monitor.
        if (maximized(win) || win === this._grabbed ||
            (same(frame, rect) && (!last || same(last, rect))) ||
            (last && same(last, rect) && frame.x === rect.x && frame.y === rect.y))
            return;
        this._requested.set(seq, rect);
        // Já no lugar (só cobre um pedido velho em curso): nada a animar.
        this._pending.set(seq, this._fresh.has(seq) || same(frame, rect) ? null : jumped ?? this._visual(win));
        win.move_resize_frame(true, rect.x, rect.y, rect.width, rect.height);
    }

    // Onde a moldura aparece na tela agora, com a animação em curso. O pivô é
    // o canto do ator (0, 0); a moldura fica em (frame - buffer) dentro dele.
    _visual(win) {
        const actor = win.get_compositor_private();
        const f = win.get_frame_rect();
        const b = win.get_buffer_rect();
        const [sx, sy] = [actor.scale_x, actor.scale_y];
        return {
            x: b.x + actor.translation_x + sx * (f.x - b.x),
            y: b.y + actor.translation_y + sy * (f.y - b.y),
            width: sx * f.width,
            height: sy * f.height,
        };
    }

    // A moldura mudou de fato (o app respondeu): a janela parte de onde
    // aparecia antes do pedido. Nunca agenda recálculo.
    _moved(win) {
        const seq = win.get_stable_sequence();
        // Pedido atendido por inteiro: deixa de contar como pedido em curso.
        const last = this._requested.get(seq);
        if (last && same(win.get_frame_rect(), last))
            this._requested.delete(seq);
        if (!this._pending.has(seq))
            return;
        const from = this._pending.get(seq);
        this._pending.delete(seq);
        const actor = win.get_compositor_private();
        const duration = this._settings.get_int('animation-duration');
        if (!from || !actor || !duration)
            return;
        const f = win.get_frame_rect();
        const b = win.get_buffer_rect();
        const sx = ANIMATE_SCALE ? from.width / f.width : 1;
        const sy = ANIMATE_SCALE ? from.height / f.height : 1;
        actor.remove_all_transitions();
        actor.set_pivot_point(0, 0);
        actor.set_scale(sx, sy);
        // Com o pivô em (0, 0), a translação compensa o deslocamento da moldura
        // dentro do ator escalado, como se o pivô fosse o canto da moldura.
        actor.set_translation(from.x - b.x - sx * (f.x - b.x), from.y - b.y - sy * (f.y - b.y), 0);
        this._animated.add(actor);
        actor.ease({
            translation_x: 0,
            translation_y: 0,
            scale_x: 1,
            scale_y: 1,
            duration,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onStopped: () => this._animated?.delete(actor),
        });
    }

    // Troca a janela em foco com a anterior/próxima da ordem, dando a volta.
    _swap(win, step) {
        if (!win || !this._eligible(win) || maximized(win))
            return;
        const wins = [...this._groups().values()].find(group => group.includes(win));
        const i = wins.indexOf(win);
        const other = wins[(i + step + wins.length) % wins.length];
        if (other === win)
            return;
        this._exchange(win, other);
        this._schedule();
    }

    _exchange(win, other) {
        const [a, b] = [this._rank(win), this._rank(other)];
        this._order.set(win.get_stable_sequence(), b);
        this._order.set(other.get_stable_sequence(), a);
    }

    // Janela solta com o ponteiro sobre a vaga de outra do grupo: trocam de
    // lugar. Fora de qualquer vaga, volta para a dela. Quem chama reparte.
    _drop(win) {
        if (!this._eligible(win) || maximized(win))
            return;
        const key = this._key(win);
        if (this._monocle.has(key))
            return; // todas as vagas são a área inteira
        const [x, y] = global.get_pointer();
        const other = this._groups().get(key).find(w => {
            const r = this._last.get(w.get_stable_sequence());
            return w !== win && r && x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height;
        });
        if (other)
            this._exchange(win, other);
    }

    // Maximizada de verdade só desmaximiza: senão não haveria atalho para
    // tirar do maximizado a janela que abriu assim.
    _toggleMonocle(win) {
        if (!win)
            return;
        if (maximized(win)) {
            win.unmaximize();
            return;
        }
        if (!this._eligible(win))
            return;
        const key = this._key(win);
        if (!this._monocle.delete(key))
            this._monocle.add(key);
        this._announce = true; // o aviso sai no _syncIcon do próximo _relayout
        this._schedule();
    }
}
