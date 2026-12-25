/* ==========================================================================
   charts.js — Chart.js integration for Altitude-vs-Time and Velocity-vs-Time
   ========================================================================== */

(function (global) {
  'use strict';

  function baseChartOptions(yLabel) {
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: {
        mode: 'index',
        intersect: false
      },
      plugins: {
        legend: {
          display: false
        },
        tooltip: {
          backgroundColor: '#191D23',
          borderColor: 'rgba(229, 231, 235, 0.2)',
          borderWidth: 1,
          titleFont: { family: 'IBM Plex Mono, monospace', size: 11 },
          bodyFont: { family: 'IBM Plex Mono, monospace', size: 11 },
          titleColor: '#E5E7EB',
          bodyColor: '#D4A45C',
          padding: 8
        }
      },
      scales: {
        x: {
          type: 'linear',
          title: {
            display: true,
            text: 'Time (s)',
            color: '#9CA3AF',
            font: { family: 'IBM Plex Mono, monospace', size: 10 }
          },
          ticks: {
            color: '#6B7280',
            font: { family: 'IBM Plex Mono, monospace', size: 10 },
            maxTicksLimit: 7
          },
          grid: {
            color: 'rgba(229, 231, 235, 0.06)'
          }
        },
        y: {
          title: {
            display: true,
            text: yLabel,
            color: '#9CA3AF',
            font: { family: 'IBM Plex Mono, monospace', size: 10 }
          },
          ticks: {
            color: '#6B7280',
            font: { family: 'IBM Plex Mono, monospace', size: 10 },
            maxTicksLimit: 6
          },
          grid: {
            color: 'rgba(229, 231, 235, 0.06)'
          }
        }
      }
    };
  }

  function createSimulationCharts(altitudeCanvas, velocityCanvas) {
    if (!global.Chart || !altitudeCanvas || !velocityCanvas) {
      return null;
    }

    const altitudeChart = new global.Chart(altitudeCanvas.getContext('2d'), {
      type: 'line',
      data: {
        datasets: [
          {
            label: 'Altitude (m)',
            data: [],
            borderColor: '#E5E7EB',
            backgroundColor: 'rgba(229, 231, 235, 0.06)',
            borderWidth: 1.75,
            pointRadius: 0,
            fill: true,
            tension: 0
          }
        ]
      },
      options: baseChartOptions('Altitude (m)')
    });

    const velocityChart = new global.Chart(velocityCanvas.getContext('2d'), {
      type: 'line',
      data: {
        datasets: [
          {
            label: 'Vertical Velocity (m/s)',
            data: [],
            borderColor: '#D4A45C',
            backgroundColor: 'rgba(212, 164, 92, 0.08)',
            borderWidth: 1.75,
            pointRadius: 0,
            fill: true,
            tension: 0
          }
        ]
      },
      options: baseChartOptions('Velocity (m/s)')
    });

    return {
      reset() {
        altitudeChart.data.datasets[0].data = [];
        velocityChart.data.datasets[0].data = [];
        altitudeChart.update();
        velocityChart.update();
      },
      push(t, altitude, velocity) {
        const altData = altitudeChart.data.datasets[0].data;
        const velData = velocityChart.data.datasets[0].data;
        altData.push({ x: Number(t.toFixed(2)), y: Number(altitude.toFixed(2)) });
        velData.push({ x: Number(t.toFixed(2)), y: Number(velocity.toFixed(2)) });
        altitudeChart.update('none');
        velocityChart.update('none');
      },
      destroy() {
        altitudeChart.destroy();
        velocityChart.destroy();
      }
    };
  }

  global.LunarCharts = {
    createSimulationCharts
  };
})(window);
