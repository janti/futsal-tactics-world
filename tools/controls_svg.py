"""Draws the controls pictures (gamepad and keyboard, English and Finnish) for docs/images.

Usage: python tools/controls_svg.py docs/images
"""
import sys
from html import escape

OUT = sys.argv[1]

C = {
    'move': '#2f6fb3',
    'ball': '#2e8b57',
    'special': '#d9822b',
    'team': '#7b5ea7',
    'menu': '#6b7280',
}

T = {
    'en': {
        'gp_title': 'Gamepad (Xbox layout) - experimental branch',
        'kb_title': 'Keyboard - experimental branch',
        'legend': [('move', 'Moving'), ('ball', 'Ball'), ('special', 'New on this branch'), ('team', 'Team'), ('menu', 'Menu / view')],
        'LT': ['LT  Sole / close control (analog)', 'Released stick: stops the ball, shields it', 'With the shot held: CHIP', 'Without the ball: jockey'],
        'LB': ['LB  Change the whole line'],
        'LS': ['Left stick  Move', 'Just after your shot: aftertouch', '(across = curl, pull back = keep down)'],
        'DP': ['D-pad  Move (and menus)'],
        'BK': ['Back  Suggested substitution'],
        'L3': ['L3 / R3  Stop the ball dead'],
        'RT': ['RT  Sprint (analog: further = faster,', 'longer touches)'],
        'RB': ['RB  Call a run', '+ right stick: run THAT way', '+ shot: FINESSE (curled) shot', '+ pass: give-and-go'],
        'Y': ['Y  Switch player'],
        'X': ['X  Chip pass (hold = higher, longer)'],
        'B': ['B  Shoot (tap = placed, hold = power)'],
        'A': ['A  Pass (hold = firmer) / tackle'],
        'RS': ['Right stick  Flick touch:', 'pushes the ball that way'],
        'ST': ['Start  Pause / menu'],
        'gk': 'Keeper with the ball in his hands: hold A / B / X to throw, stick aims',
        'kb': [
            ('move', 'W A S D / arrows', 'Move; just after your shot: aftertouch'),
            ('ball', 'Z / J', 'Pass (hold = firmer) / tackle'),
            ('ball', 'X / K', 'Shoot (tap = placed, hold = power)'),
            ('ball', 'C / L', 'Chip pass (hold = higher, longer)'),
            ('ball', 'Shift', 'Sprint'),
            ('ball', 'Space', 'Sole / close control; with the shot: CHIP'),
            ('special', 'B / U', 'Call a run; with the shot: FINESSE shot'),
            ('team', 'V / I', 'Switch player'),
            ('team', 'N', 'Suggested substitution'),
            ('team', 'M', 'Change the whole line'),
            ('menu', 'Esc / P', 'Pause'),
            ('menu', '5 / F5', 'Camera preset'),
            ('menu', '6', 'Camera lab'),
            ('menu', '7', 'AI overlay on the radar'),
            ('menu', 'H', 'Help'),
            ('menu', 'R', 'Tactical Lab: restart the scenario'),
        ],
        'kb_note': 'Right-stick flicks and directed runs are gamepad only.',
    },
    'fi': {
        'gp_title': 'Peliohjain (Xbox-asettelu) - kokeiluhaara',
        'kb_title': 'Näppäimistö - kokeiluhaara',
        'legend': [('move', 'Liike'), ('ball', 'Pallo'), ('special', 'Uutta tässä haarassa'), ('team', 'Joukkue'), ('menu', 'Valikko / näkymä')],
        'LT': ['LT  Pohjakontrolli (analoginen)', 'Tatti vapaana: pysäyttää, suojaa pallon', 'Laukaisunapin kanssa: VASKITUS', 'Ilman palloa: sivuttainen puolustusasento'],
        'LB': ['LB  Koko kentällisen vaihto'],
        'LS': ['Vasen tatti  Liike', 'Heti laukauksen jälkeen: aftertouch', '(sivulle = kierre, taakse = pitää alhaalla)'],
        'DP': ['Ristiohjain  Liike (ja valikot)'],
        'BK': ['Back  Ehdotettu vaihto'],
        'L3': ['L3 / R3  Pysäytä pallo'],
        'RT': ['RT  Spurtti (analoginen: syvemmälle =', 'kovempaa, pidemmät kosketukset)'],
        'RB': ['RB  Kutsu juoksuun', '+ oikea tatti: juoksu SIIHEN suuntaan', '+ laukaus: KIERRELAUKAUS', '+ syöttö: seinäsyöttö'],
        'Y': ['Y  Vaihda pelaajaa'],
        'X': ['X  Chippi (pidä = korkeampi, pidempi)'],
        'B': ['B  Laukaus (napautus = sijoitus, pidä = voima)'],
        'A': ['A  Syöttö (pidä = kovempi) / taklaus'],
        'RS': ['Oikea tatti  Kosketus:', 'tönäisee pallon siihen suuntaan'],
        'ST': ['Start  Tauko / valikko'],
        'gk': 'Maalivahdilla pallo käsissä: pidä A / B / X = heitto, tatti suuntaa',
        'kb': [
            ('move', 'W A S D / nuolet', 'Liike; heti laukauksen jälkeen: aftertouch'),
            ('ball', 'Z / J', 'Syöttö (pidä = kovempi) / taklaus'),
            ('ball', 'X / K', 'Laukaus (napautus = sijoitus, pidä = voima)'),
            ('ball', 'C / L', 'Chippi (pidä = korkeampi, pidempi)'),
            ('ball', 'Shift', 'Spurtti'),
            ('ball', 'Välilyönti', 'Pohjakontrolli; laukauksen kanssa: VASKITUS'),
            ('special', 'B / U', 'Kutsu juoksuun; laukauksen kanssa: KIERRELAUKAUS'),
            ('team', 'V / I', 'Vaihda pelaajaa'),
            ('team', 'N', 'Ehdotettu vaihto'),
            ('team', 'M', 'Koko kentällisen vaihto'),
            ('menu', 'Esc / P', 'Tauko'),
            ('menu', '5 / F5', 'Kameran esiasetus'),
            ('menu', '6', 'Kameralaboratorio'),
            ('menu', '7', 'Tekoälykerros tutkassa'),
            ('menu', 'H', 'Ohje'),
            ('menu', 'R', 'Taktiikkalaboratorio: aloita tilanne alusta'),
        ],
        'kb_note': 'Oikean tatin kosketukset ja ohjatut juoksut vain peliohjaimella.',
    },
}

FONT = "font-family='Segoe UI, Helvetica, Arial, sans-serif'"


def text_block(x, y, lines, color, anchor='start', size=15):
    out = []
    for i, line in enumerate(lines):
        weight = '700' if i == 0 else '400'
        fill = color if i == 0 else '#1f2937'
        out.append(
            f"<text x='{x}' y='{y + i * 19}' {FONT} font-size='{size}' font-weight='{weight}' "
            f"fill='{fill}' text-anchor='{anchor}'>{escape(line)}</text>"
        )
    return '\n'.join(out)


def leader(x1, y1, x2, y2, color):
    return (
        f"<line x1='{x1}' y1='{y1}' x2='{x2}' y2='{y2}' stroke='{color}' stroke-width='1.6'/>"
        f"<circle cx='{x1}' cy='{y1}' r='4' fill='{color}'/>"
    )


def legend(lang, x, y):
    out = []
    for i, (k, label) in enumerate(T[lang]['legend']):
        cx = x + i * 190
        out.append(f"<rect x='{cx}' y='{y - 12}' width='16' height='16' rx='3' fill='{C[k]}'/>")
        out.append(f"<text x='{cx + 24}' y='{y + 1}' {FONT} font-size='14' fill='#1f2937'>{escape(label)}</text>")
    return '\n'.join(out)


def gamepad(lang):
    t = T[lang]
    W, H = 1760, 740
    cx, cy = 880, 420
    parts = [
        f"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 {W} {H}'>",
        f"<rect width='{W}' height='{H}' fill='#ffffff'/>",
        f"<text x='{W / 2}' y='44' {FONT} font-size='26' font-weight='700' fill='#111827' text-anchor='middle'>{escape(t['gp_title'])}</text>",
        legend(lang, W / 2 - 470, 84),
        # Body
        f"<path d='M {cx - 250} {cy - 120} Q {cx} {cy - 170} {cx + 250} {cy - 120} "
        f"Q {cx + 330} {cy - 100} {cx + 350} {cy + 40} Q {cx + 375} {cy + 210} {cx + 280} {cy + 230} "
        f"Q {cx + 220} {cy + 240} {cx + 160} {cy + 120} Q {cx} {cy + 80} {cx - 160} {cy + 120} "
        f"Q {cx - 220} {cy + 240} {cx - 280} {cy + 230} Q {cx - 375} {cy + 210} {cx - 350} {cy + 40} "
        f"Q {cx - 330} {cy - 100} {cx - 250} {cy - 120} Z' fill='#e5e7eb' stroke='#374151' stroke-width='3'/>",
        # Triggers and bumpers
        f"<rect x='{cx - 300}' y='{cy - 190}' width='110' height='40' rx='14' fill='{C['ball']}' opacity='0.85'/>",
        f"<text x='{cx - 245}' y='{cy - 164}' {FONT} font-size='18' font-weight='700' fill='white' text-anchor='middle'>LT</text>",
        f"<rect x='{cx + 190}' y='{cy - 190}' width='110' height='40' rx='14' fill='{C['ball']}' opacity='0.85'/>",
        f"<text x='{cx + 245}' y='{cy - 164}' {FONT} font-size='18' font-weight='700' fill='white' text-anchor='middle'>RT</text>",
        f"<rect x='{cx - 290}' y='{cy - 145}' width='120' height='22' rx='10' fill='{C['team']}'/>",
        f"<text x='{cx - 230}' y='{cy - 129}' {FONT} font-size='14' font-weight='700' fill='white' text-anchor='middle'>LB</text>",
        f"<rect x='{cx + 170}' y='{cy - 145}' width='120' height='22' rx='10' fill='{C['special']}'/>",
        f"<text x='{cx + 230}' y='{cy - 129}' {FONT} font-size='14' font-weight='700' fill='white' text-anchor='middle'>RB</text>",
        # Left stick
        f"<circle cx='{cx - 210}' cy='{cy - 40}' r='46' fill='#9ca3af' stroke='#374151' stroke-width='2'/>",
        f"<circle cx='{cx - 210}' cy='{cy - 40}' r='30' fill='{C['move']}'/>",
        f"<text x='{cx - 210}' y='{cy - 34}' {FONT} font-size='13' font-weight='700' fill='white' text-anchor='middle'>L / L3</text>",
        # D-pad
        f"<rect x='{cx - 135}' y='{cy + 30}' width='26' height='78' rx='4' fill='{C['move']}'/>",
        f"<rect x='{cx - 161}' y='{cy + 56}' width='78' height='26' rx='4' fill='{C['move']}'/>",
        # Right stick
        f"<circle cx='{cx + 120}' cy='{cy + 69}' r='46' fill='#9ca3af' stroke='#374151' stroke-width='2'/>",
        f"<circle cx='{cx + 120}' cy='{cy + 69}' r='30' fill='{C['special']}'/>",
        f"<text x='{cx + 120}' y='{cy + 75}' {FONT} font-size='13' font-weight='700' fill='white' text-anchor='middle'>R / R3</text>",
        # Back / Start
        f"<rect x='{cx - 70}' y='{cy - 55}' width='36' height='20' rx='10' fill='{C['team']}'/>",
        f"<rect x='{cx + 34}' y='{cy - 55}' width='36' height='20' rx='10' fill='{C['menu']}'/>",
    ]
    # Face buttons
    fb = {'Y': (cx + 210, cy - 95, '#d4a017'), 'X': (cx + 160, cy - 45, '#2563eb'),
          'B': (cx + 260, cy - 45, '#dc2626'), 'A': (cx + 210, cy + 5, '#16a34a')}
    for k, (x, y, col) in fb.items():
        parts.append(f"<circle cx='{x}' cy='{y}' r='22' fill='{col}' stroke='#111827' stroke-width='1.5'/>")
        parts.append(f"<text x='{x}' y='{y + 7}' {FONT} font-size='20' font-weight='700' fill='white' text-anchor='middle'>{k}</text>")
    # Labels: left column (anchor end), right column (anchor start)
    L = cx - 400
    R = cx + 400
    labels = [
        ('LT', C['ball'], (cx - 300, cy - 170), (L, 150), 'end'),
        ('LB', C['team'], (cx - 290, cy - 134), (L, 255), 'end'),
        ('LS', C['move'], (cx - 256, cy - 40), (L, 330), 'end'),
        ('L3', C['move'], (cx - 240, cy - 20), (L, 425), 'end'),
        ('BK', C['team'], (cx - 70, cy - 45), (L, 505), 'end'),
        ('DP', C['move'], (cx - 161, cy + 69), (L, 585), 'end'),
        ('RT', C['ball'], (cx + 300, cy - 170), (R, 130), 'start'),
        ('RB', C['special'], (cx + 290, cy - 134), (R, 200), 'start'),
        ('Y', '#a16207', (cx + 232, cy - 95), (R, 305), 'start'),
        ('B', '#dc2626', (cx + 282, cy - 45), (R, 350), 'start'),
        ('X', '#2563eb', (cx + 160, cy - 23), (R, 395), 'start'),
        ('A', '#16a34a', (cx + 232, cy + 5), (R, 440), 'start'),
        ('ST', C['menu'], (cx + 70, cy - 45), (R, 505), 'start'),
        ('RS', C['special'], (cx + 166, cy + 69), (R, 585), 'start'),
    ]
    for key, col, (px, py), (lx, ly), anchor in labels:
        lines = t[key]
        tx = lx - 10 if anchor == 'end' else lx + 10
        parts.append(leader(px, py, lx, ly - 5, col))
        parts.append(text_block(tx, ly, lines, col, anchor))
    parts.append(
        f"<text x='{W / 2}' y='{H - 40}' {FONT} font-size='16' fill='#374151' text-anchor='middle'>{escape(t['gk'])}</text>"
    )
    parts.append('</svg>')
    return '\n'.join(parts)


def keyboard(lang):
    t = T[lang]
    groups = {}
    for g, keys, _ in t['kb']:
        for k in keys.replace(' / ', ' ').split():
            groups.setdefault(k, g)
    # Name aliases on the keys drawn.
    alias = {'nuolet': None, 'arrows': None}
    W, H = 1400, 830
    u = 52
    x0, y0 = 60, 130
    rows = [
        [('Esc', 1)] + [(None, 0.5)] + [(f'F{i}', 1) for i in range(1, 6)],
        [('`', 1)] + [(str(i), 1) for i in range(1, 10)] + [('0', 1), ('-', 1), ('=', 1), ('Bksp', 2)],
        [('Tab', 1.5)] + [(c, 1) for c in 'QWERTYUIOP'] + [('[', 1), (']', 1)],
        [('Caps', 1.8)] + [(c, 1) for c in 'ASDFGHJKL'] + [(';', 1), ("'", 1), ('Enter', 1.7)],
        [('Shift', 2.3)] + [(c, 1) for c in 'ZXCVBNM'] + [(',', 1), ('.', 1), ('/', 1), ('Shift', 2.2)],
        [('Ctrl', 1.4), (None, 1.1), ('Space', 6.5), (None, 1.1), ('Ctrl', 1.4)],
    ]
    space_name = 'Välilyönti' if lang == 'fi' else 'Space'
    parts = [
        f"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 {W} {H}'>",
        f"<rect width='{W}' height='{H}' fill='#ffffff'/>",
        f"<text x='{W / 2}' y='44' {FONT} font-size='26' font-weight='700' fill='#111827' text-anchor='middle'>{escape(t['kb_title'])}</text>",
        legend(lang, 245, 84),
    ]

    def key_color(name):
        if name in ('Space',):
            return C[groups.get(space_name, 'ball')]
        if name in ('Shift',):
            return C['ball']
        if name == 'Esc':
            return C['menu']
        if name == 'F5':
            return C['menu']
        g = groups.get(name)
        return C[g] if g else None

    for r, row in enumerate(rows):
        x = x0
        y = y0 + r * (u + 8)
        for name, w in row:
            if name is None:
                x += w * u
                continue
            col = key_color(name)
            fill = col or '#f3f4f6'
            tc = 'white' if col else '#6b7280'
            parts.append(
                f"<rect x='{x}' y='{y}' width='{w * u - 6}' height='{u - 6}' rx='7' fill='{fill}' stroke='#9ca3af'/>"
            )
            parts.append(
                f"<text x='{x + (w * u - 6) / 2}' y='{y + (u - 6) / 2 + 6}' {FONT} font-size='17' font-weight='700' fill='{tc}' text-anchor='middle'>{escape(name)}</text>"
            )
            x += w * u
    # Arrow keys
    ax, ay = x0 + 15.6 * u, y0 + 4 * (u + 8)
    for name, dx, dy in (('↑', 1, 0), ('←', 0, 1), ('↓', 1, 1), ('→', 2, 1)):
        parts.append(
            f"<rect x='{ax + dx * u}' y='{ay + dy * (u + 8)}' width='{u - 6}' height='{u - 6}' rx='7' fill='{C['move']}' stroke='#9ca3af'/>"
        )
        parts.append(
            f"<text x='{ax + dx * u + (u - 6) / 2}' y='{ay + dy * (u + 8) + 30}' {FONT} font-size='20' font-weight='700' fill='white' text-anchor='middle'>{name}</text>"
        )
    # Legend table
    ty = y0 + 6 * (u + 8) + 40
    col_w = 640
    for i, (g, keys, what) in enumerate(t['kb']):
        cx = x0 + (i // 8) * col_w
        cy = ty + (i % 8) * 30
        parts.append(f"<rect x='{cx}' y='{cy - 15}' width='14' height='14' rx='3' fill='{C[g]}'/>")
        parts.append(f"<text x='{cx + 22}' y='{cy - 2}' {FONT} font-size='16' font-weight='700' fill='#111827'>{escape(keys)}</text>")
        parts.append(f"<text x='{cx + 190}' y='{cy - 2}' {FONT} font-size='16' fill='#1f2937'>{escape(what)}</text>")
    parts.append(
        f"<text x='{W / 2}' y='{H - 30}' {FONT} font-size='16' fill='#374151' text-anchor='middle'>{escape(t['kb_note'])}</text>"
    )
    parts.append('</svg>')
    return '\n'.join(parts)


for lang in ('en', 'fi'):
    with open(f'{OUT}/controls-gamepad-{lang}.svg', 'w', encoding='utf8') as f:
        f.write(gamepad(lang))
    with open(f'{OUT}/controls-keyboard-{lang}.svg', 'w', encoding='utf8') as f:
        f.write(keyboard(lang))
print('ok')
