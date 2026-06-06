set terminal png size 800,600
set output 'development/guides/memory/images/kswapd-lmkd-interaction/memory_pressure_plot.png'
set datafile separator ','
set title "Memory Pressure Simulation"
set xlabel "Time (seconds)"
set ylabel "Memory (MB)"
set y2label "PSI / kswapd / Kill"
set ytics nomirror
set y2tics 0,0.2,1
set grid

plot 'development/guides/memory/resources/kswapd-lmkd-interaction/sample_data.csv' using 1:2 with lines title 'Free Memory (MB)' axis x1y1, \
     'development/guides/memory/resources/kswapd-lmkd-interaction/sample_data.csv' using 1:($5/100.0) with lines title 'PSI (some) fraction' axis x1y2 lw 2, \
     'development/guides/memory/resources/kswapd-lmkd-interaction/sample_data.csv' using 1:3 with impulses title 'kswapd Active' axis x1y2 lw 2, \
     'development/guides/memory/resources/kswapd-lmkd-interaction/sample_data.csv' using 1:4 with impulses title 'LMKD Kill' axis x1y2 lw 3
