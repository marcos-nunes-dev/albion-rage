# License of the capture helper

The files in this folder (`record.py`, `diagnose.py` and the build scripts) are licensed under the
**GNU General Public License, version 2 or (at your option) any later version** (GPL-2.0-or-later),
unlike the rest of the repository (GPL-3.0-only).

Why: the helper is built into `ang-capture.exe` together with [Scapy](https://scapy.net), which is
licensed GPL-2.0-only. GPL-2.0-or-later code can be combined with it; GPL-3.0-only code cannot.

The desktop app (`apps/recorder`) runs `ang-capture.exe` as a separate program and reads its output;
it stays under the repository's GPL-3.0 license.

The full text of the GPL version 2 is at https://www.gnu.org/licenses/old-licenses/gpl-2.0.txt.
