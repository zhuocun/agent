# One build, every check. Prints its hash first so results can be tied to a file.
cd /tmp/ref/pw; rm -f ../out/{fc,fw,tc,con*,done}.txt ../out/fail-* ../con/*.json; export V=1
sha256sum ../work/index.html > ../out/sha.txt
node flow.js chromium > ../out/fc.txt 2>&1; node flow.js webkit > ../out/fw.txt 2>&1
node touch.js > ../out/tc.txt 2>&1
for g in light,light-fallback dark,dark-fallback light-rt,dark-rt light-ic,dark-ic; do node con.js chromium $g > ../out/con-$g.txt 2>&1 & done; wait
python3 ../con.py > ../out/con.txt 2>&1
node con2.js > ../out/con2.txt 2>&1; python3 ../con2.py >> ../out/con2.txt 2>&1
sha256sum ../work/index.html >> ../out/sha.txt; date > ../out/done.txt
