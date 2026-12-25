"""Prints the reason and the crashed thread of an Apple .ips crash report."""
import json, sys

report = json.loads(open(sys.argv[1]).read().split('\n', 1)[1])
print('CRASH', report.get('exception'), report.get('termination'), report.get('asi'))
images = report['usedImages']
def show(frames):
    for frame in frames[:25]:
        print('  ', images[frame['imageIndex']].get('name'), frame.get('symbol'), frame.get('sourceFile', ''), frame.get('sourceLine', ''))
show(report.get('lastExceptionBacktrace', []))
print('THREAD')
show(next((t['frames'] for t in report['threads'] if t.get('triggered')), []))
