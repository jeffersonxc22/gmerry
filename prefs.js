// Preferências do GMerry: gap, animação, tiling ao habilitar e o atalho.
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class GMerryPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const page = new Adw.PreferencesPage();
        window.add(page);

        const tiling = new Adw.PreferencesGroup({title: 'Tiling'});
        page.add(tiling);
        const spin = (key, title, max, subtitle = '') => {
            const row = Adw.SpinRow.new_with_range(0, max, 1);
            Object.assign(row, {title, subtitle});
            settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
            tiling.add(row);
        };
        spin('gap', 'Gap (px)', 64);
        spin('animation-duration', 'Duração da animação (ms)', 1000, '0 desliga a animação');
        const startup = new Adw.SwitchRow({title: 'Tiling ligado ao habilitar', subtitle: 'No login ou ao recarregar a extensão'});
        settings.bind('tile-on-startup', startup, 'active', Gio.SettingsBindFlags.DEFAULT);
        tiling.add(startup);

        const keys = new Adw.PreferencesGroup({
            title: 'Atalhos',
            description: 'Super+F e Super+Esquerda/Direita seguem os atalhos de janela das Configurações do GNOME.',
        });
        page.add(keys);
        const entry = new Adw.EntryRow({
            title: 'Ligar e desligar o tiling (ex.: <Super>t; vazio: sem atalho)',
            text: settings.get_strv('toggle-tiling')[0] ?? '',
            show_apply_button: true,
            use_markup: false, // senão o <Super> do título vira marcação
        });
        entry.connect('changed', () => entry.remove_css_class('error'));
        entry.connect('apply', () => {
            const text = entry.text.trim();
            const [ok, key, mods] = Gtk.accelerator_parse(text);
            // Sem modificador, uma letra sozinha capturaria a tecla na sessão inteira.
            if (text && !(ok && key && mods)) {
                entry.add_css_class('error');
                return;
            }
            settings.set_strv('toggle-tiling', text ? [text] : []);
        });
        keys.add(entry);
    }
}
