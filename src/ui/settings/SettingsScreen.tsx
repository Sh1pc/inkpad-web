import type { ComponentChildren } from 'preact';
import type { Prefs } from '../../state/prefs';
import { prefs } from '../../state/services';
import { Icon, ICONS, IconButton } from '../components';
import { useStore } from '../hooks';

type FlagKey = { [K in keyof Prefs]: Prefs[K] extends boolean ? K : never }[keyof Prefs];

const setFlag = (key: FlagKey, value: boolean) => prefs.set((p) => ({ ...p, [key]: value }) as Prefs);

const THEMES: readonly { value: Prefs['theme']; label: string }[] = [
  { value: 'system', label: 'Как в системе' },
  { value: 'light', label: 'Светлая' },
  { value: 'dark', label: 'Тёмная' },
];

function Toggle({ flag, title, hint }: { flag: FlagKey; title: string; hint: string }) {
  const value = useStore(prefs)[flag];
  return (
    <label class="toggle-row">
      <span>
        <strong>{title}</strong>
        <small>{hint}</small>
      </span>
      <input type="checkbox" class="switch" checked={value} onChange={(e) => setFlag(flag, e.currentTarget.checked)} />
    </label>
  );
}

const CORNERS: readonly { value: Prefs['minimapCorner']; label: string }[] = [
  { value: 'tl', label: '↖' }, { value: 'tr', label: '↗' }, { value: 'bl', label: '↙' }, { value: 'br', label: '↘' },
];

function MinimapCorner() {
  const { minimapCorner, minimap } = useStore(prefs);
  return (
    <div class="toggle-row">
      <span>
        <strong>Угол мини-карты</strong>
        <small>По умолчанию справа вверху, чтобы не мешала пишущей руке</small>
      </span>
      <div class="segments">
        {CORNERS.map((c) => (
          <button key={c.value} type="button" disabled={!minimap} aria-label={`Угол ${c.label}`} class={minimapCorner === c.value ? 'selected' : ''}
            onClick={() => prefs.set((p) => ({ ...p, minimapCorner: c.value }))}>{c.label}</button>
        ))}
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <section class="settings-group glass">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function SettingsScreen({ onBack }: { onBack(): void }) {
  const { theme } = useStore(prefs);
  return (
    <div class="library settings">
      <header class="lib-top">
        <IconButton icon={ICONS.back} title="К библиотеке" onClick={onBack} />
        <h1>Настройки</h1>
      </header>

      <Group title="Оформление">
        <div class="segments">
          {THEMES.map((t) => (
            <button key={t.value} type="button" class={theme === t.value ? 'selected' : ''} onClick={() => prefs.set((p) => ({ ...p, theme: t.value }))}>
              {t.label}
            </button>
          ))}
        </div>
      </Group>

      <Group title="Редактор">
        <Toggle flag="toolbarVisible" title="Верхняя панель" hint="Скройте кнопки, которыми не пользуетесь" />
        <Toggle flag="floatingRail" title="Плавающая левая панель" hint="Выключено — панель закреплена у левого края" />
        <Toggle flag="canvasGrid" title="Сетка холста" hint="Клетка вместо точек на новых бесконечных холстах" />
        <Toggle flag="fingerDraw" title="Рисовать пальцем" hint="Одним пальцем рисуем, двумя — листаем и масштабируем" />
        <Toggle flag="scratchOut" title="Зачёркивание" hint="Зигзаг поверх штриха стирает его" />
        <Toggle flag="holdToShape" title="Удержание для фигур" hint="Задержите перо в конце штриха, чтобы выровнять фигуру" />
        <Toggle flag="radialMenu" title="Круговое меню" hint="Удержание открывает быстрые действия" />
        <Toggle flag="minimap" title="Мини-карта" hint="Вид всего холста в углу" />
        <MinimapCorner />
        <Toggle flag="gestureHint" title="Подсказка жестов" hint="Строка с подсказкой внизу редактора" />
      </Group>

      <p class="settings-note">
        <Icon path={ICONS.gear} /> Переключатели сохраняются сразу; функции подключаются по мере готовности.
      </p>
    </div>
  );
}
