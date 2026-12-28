# wkshot.sh out.png w h url js : real WebKitGTK on screen
export DISPLAY=:1; cd /tmp/ref
GDK_BACKEND=x11 python3 wk.py "$4" /tmp/ref/out/_snap.png $2 $3 "$5" >/tmp/ref/out/_wk.txt 2>&1 & P=$!
sleep 3.9; ID=$(xdotool search --pid $P 2>/dev/null | tail -1); eval $(xdotool getwindowgeometry --shell $ID 2>/dev/null)
ffmpeg -y -loglevel error -f x11grab -video_size $(xdpyinfo | awk '/dimensions/{print $2}') -i :1 -frames:v 1 /tmp/ref/out/_full.png; echo "$X $Y $WIDTH $HEIGHT"; wait $P; cat out/_wk.txt | tail -2
python3 -c "
from PIL import Image;i=Image.open('/tmp/ref/out/_full.png');print(i.size);i.crop((${X:-0},${Y:-0},${X:-0}+$2,${Y:-0}+$3)).save('$1')"
