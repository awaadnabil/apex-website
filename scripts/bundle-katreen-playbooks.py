# Rebuilds supabase/functions/katreen-ig/playbooks.ts from a clone of
# github.com/Jakeschincariol/instagram-agent-skill. Usage: python3 scripts/bundle-katreen-playbooks.py /path/to/clone
import json, os, sys
root = sys.argv[1]
src = os.path.join(root, 'skills')
out = {}
for n in sorted(os.listdir(src)):
    t = open(os.path.join(src, n, 'SKILL.md'), encoding='utf-8').read()
    if t.startswith('---'):
        t = t.split('---', 2)[2]
    out[n] = t.strip()
voice = open(os.path.join(root, 'templates', 'voice.md'), encoding='utf-8').read()
dest = os.path.join(os.path.dirname(__file__), '..', 'supabase', 'functions', 'katreen-ig', 'playbooks.ts')
with open(dest, 'w', encoding='utf-8') as f:
    f.write('// The 13 Instagram playbooks from Jakeschincariol/instagram-agent-skill (MIT), bundled verbatim\n// so Katreen follows the same rules as the ig-* skills. Regenerate with scripts/bundle-katreen-playbooks.py.\n')
    f.write('export const PLAYBOOKS: Record<string, string> = ' + json.dumps(out, ensure_ascii=False, indent=1) + ';\n')
    f.write('export const VOICE_TEMPLATE = ' + json.dumps(voice, ensure_ascii=False) + ';\n')
print('wrote', dest)
