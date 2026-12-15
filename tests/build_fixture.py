"""Builds tests/fixture.json: property tabs in the tracker Sheet's layout, from the master checklist."""
import json, sys, datetime, openpyxl

src = sys.argv[1]
wb = openpyxl.load_workbook(src, data_only=True)
ws = wb['Onboarding']
items = []
for r in ws.iter_rows(min_row=7, values_only=True):
    phase, item, applies, team, offset = r[0], r[1], r[2], r[3], r[4]
    if item and applies:
        items.append((str(phase), str(item), str(applies), team or '', offset))

def tab(name, code, golive, details, marks):
    rows = [[name, '', '', '', '', '', '=HYPERLINK("#gid=0","Back to Dashboard")']]
    rows.append(['', 'Address', details['address'], '', 'Go-Live (Day 0)', {'date': golive}])
    rows.append(['', 'Owner', details['owner'], '', 'Transition', 'Onboarding'])
    rows.append(['', 'Owner contact', 'TBD', '', 'Type', details['type']])
    rows.append(['', 'HRG lead', 'Aamir', '', 'Units', details['units']])
    rows.append(['', 'Key notes', details['notes']])
    rows.append(['', 'Progress', 'Done', 'Tasks', 'Overdue', 'Blocked or waiting', 'Most urgent open task'])
    rows.append(['', '=SPARKLINE()', '=COUNTIF()', '=COUNTIFS()', '=COUNTIFS()', '=COUNTIFS()', '=LET()'])
    rows.append([])
    rows.append(['Done', 'Task', 'Phase', 'Who', 'Due date', 'Status', 'Notes', 'Usual team', 'Days from Go-Live'])
    cur = None; i = 0
    for phase, item, applies, team, offset in items:
        if code not in applies: continue
        if phase != cur:
            cur = phase; n = len(rows) + 1
            rows.append(['', phase, '', '', '', '', '=COUNTIFS($C$11:$C,$B%d)' % n])
        n = len(rows) + 1
        m = marks.get(i, {})
        rows.append([m.get('done', False), item, phase, m.get('who', ''), '=IF(OR($F$2="",$I%d=""),"",$F$2+$I%d)' % (n, n),
                     m.get('status', ''), m.get('notes', ''), team, offset if offset is not None else ''])
        i += 1
    return {'name': name, 'rows': rows}

tabs = [
    tab('Bethune Lofts', 'R', '2026-12-11', {'address': '1800 W Bethune St, Detroit, MI', 'owner': 'Churchill Real Estate', 'type': 'REO / deed-in-lieu takeover', 'units': 48, 'notes': 'Sample data for local testing.'},
        {0: {'done': True, 'who': 'LC', 'notes': 'Done: accepted by email Dec 11.'}, 1: {'who': 'Aamir', 'status': 'In Progress'}, 3: {'who': 'Cristali', 'status': 'Waiting on Owner', 'notes': 'Asked for W-9 <b>twice</b>.'}, 5: {'who': 'Tiz', 'status': 'Blocked'}, 40: {'who': 'Aamir'}}),
    tab('Alverton Townhomes', 'S', '2026-09-11', {'address': 'Charlotte, NC', 'owner': 'Empire Communities', 'type': 'Standard Entrata (BTR lease-up)', 'units': 60, 'notes': ''},
        {k: {'done': True} for k in range(0, 30)}),
    tab('Viking Cove', 'S', '2027-02-01', {'address': 'Jasper, AL', 'owner': 'Wrightwell', 'type': 'Standard Entrata (BTR takeover)', 'units': 120, 'notes': 'Prospect. Go-Live is a placeholder.'}, {}),
]
non = [{'name': 'Dashboard', 'rows': [['Property Transitions']]}, {'name': 'My Tasks', 'rows': [['My Tasks']]}]
json.dump({'tabs': non + tabs}, open(sys.argv[2], 'w'), indent=0, default=str)
print({t['name']: len(t['rows']) for t in tabs})
