// Dashboard charts for PreTrack: subject priority, weekly activity and study trend.
// Subject priority shows today's completed hours per subject. Supports any subject name.
const KNOWN_COLORS = {
    Physics: "#f97316",
    Chemistry: "#56b892",
    Mathematics: "#fbbf24",
    Exams: "#d97706"
};

const FALLBACK_COLORS = [
    "#fb923c", "#f59e0b", "#ea580c", "#56b892",
    "#fbbf24", "#fdba74", "#dd8590", "#d97706"
];

const GRID_COLOR = "rgba(255, 255, 255, 0.07)";
const TICK_COLOR = "#a1a1aa";

function subjectColor(subject) {
    const name = String(subject || "");
    if (KNOWN_COLORS[name]) return KNOWN_COLORS[name];

    let hash = 0;
    for (let i = 0; i < name.length; i += 1) {
        hash = (hash * 31 + name.charCodeAt(i)) % 9973;
    }
    return FALLBACK_COLORS[hash % FALLBACK_COLORS.length];
}

function tooltipOptions() {
    return {
        backgroundColor: "rgba(9, 10, 12, 0.95)",
        borderColor: "rgba(255, 255, 255, 0.12)",
        borderWidth: 1,
        padding: 12,
        cornerRadius: 10,
        titleColor: "#ffffff",
        bodyColor: "#d4d4d8",
        displayColors: false
    };
}

function axisOptions() {
    return {
        x: {
            grid: { display: false },
            border: { display: false },
            ticks: { color: TICK_COLOR, font: { size: 11, weight: "600" } }
        },
        y: {
            beginAtZero: true,
            grid: { color: GRID_COLOR },
            border: { display: false },
            ticks: {
                color: TICK_COLOR,
                font: { size: 11 },
                precision: 0,
                callback: (value) => `${value}h`
            }
        }
    };
}

// Draws a total in the center of the doughnut chart.
const centerLabelPlugin = {
    id: "centerLabel",
    afterDraw(chart, args, options) {
        if (!options || !options.text) return;

        const { ctx, chartArea } = chart;
        if (!chartArea) return;

        const x = (chartArea.left + chartArea.right) / 2;
        const y = (chartArea.top + chartArea.bottom) / 2;

        ctx.save();
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#ffffff";
        ctx.font = "700 20px Inter, sans-serif";
        ctx.fillText(options.text, x, y - 4);
        ctx.fillStyle = TICK_COLOR;
        ctx.font = "500 11px Inter, sans-serif";
        ctx.fillText(options.caption || "", x, y + 16);
        ctx.restore();
    }
};

class DashboardCharts {
    constructor() {
        this.subject = null;
        this.weekly = null;
        this.trend = null;
    }

    getCanvas(id) {
        if (typeof Chart === "undefined") return null;
        return document.getElementById(id);
    }

    // Resize charts after their section becomes visible.
    resize() {
        this.subject?.resize?.();
        this.weekly?.resize?.();
        this.trend?.resize?.();
    }

    // Today's completed hours per subject (doughnut).
    update(goals) {
        const canvas = this.getCanvas("subjectPriorityChart");
        if (!canvas) return false;

        try {
            const ctx = canvas.getContext("2d");
            const chartData = this.prepareChartData(goals);
            const hasData = chartData.labels.length > 0;
            const total = hasData ? chartData.datasets[0].data.reduce((sum, value) => sum + value, 0) : 0;
            const centerText = hasData ? `${Number(total.toFixed(2))}h` : "";

            if (!this.subject) {
                this.subject = new Chart(ctx, {
                    type: "doughnut",
                    data: chartData,
                    plugins: [centerLabelPlugin],
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        cutout: "68%",
                        radius: "90%",
                        plugins: {
                            legend: { display: false },
                            tooltip: {
                                ...tooltipOptions(),
                                enabled: hasData,
                                callbacks: {
                                    label: (context) => `${context.raw} hours`
                                }
                            },
                            centerLabel: { text: centerText, caption: "today" }
                        },
                        animation: {
                            animateScale: true,
                            animateRotate: true,
                            duration: 700
                        }
                    }
                });
            } else {
                this.subject.data = chartData;
                this.subject.options.plugins.tooltip.enabled = hasData;
                this.subject.options.plugins.centerLabel.text = centerText;
                this.subject.update();
            }

            return true;
        } catch (error) {
            console.error("Error updating subject chart:", error);
            return false;
        }
    }

    prepareChartData(goals) {
        const totals = {};

        (goals || []).forEach((goal) => {
            if (!goal.completed) return;
            const time = parseFloat(goal.timeSpent) || 0;
            if (time <= 0) return;
            totals[goal.subject] = (totals[goal.subject] || 0) + time;
        });

        const entries = Object.entries(totals).sort((a, b) => b[1] - a[1]);

        if (!entries.length) {
            return {
                labels: [],
                datasets: [{
                    data: [1],
                    backgroundColor: ["rgba(255, 255, 255, 0.07)"],
                    borderColor: ["transparent"],
                    borderWidth: 0
                }]
            };
        }

        return {
            labels: entries.map(([subject]) => subject),
            datasets: [{
                data: entries.map(([, hours]) => hours),
                backgroundColor: entries.map(([subject]) => subjectColor(subject)),
                borderColor: "rgba(16, 17, 20, 0.9)",
                borderWidth: 3,
                hoverOffset: 8
            }]
        };
    }

    // Completed hours per day as bars. days: [{ label, hours, isToday }]
    updateWeekly(days) {
        const canvas = this.getCanvas("weeklyChart");
        if (!canvas) return false;

        const list = Array.isArray(days) ? days : [];
        const data = {
            labels: list.map((day) => day.label),
            datasets: [{
                data: list.map((day) => Number(day.hours) || 0),
                backgroundColor: list.map((day) =>
                    day.isToday ? "#fb923c" : "rgba(251, 146, 60, 0.72)"
                ),
                hoverBackgroundColor: "#fb923c",
                borderRadius: 8,
                borderSkipped: false,
                maxBarThickness: 34
            }]
        };

        try {
            if (!this.weekly) {
                this.weekly = new Chart(canvas.getContext("2d"), {
                    type: "bar",
                    data,
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: { display: false },
                            tooltip: {
                                ...tooltipOptions(),
                                callbacks: {
                                    label: (context) => `${context.raw} hours completed`
                                }
                            }
                        },
                        scales: axisOptions(),
                        animation: { duration: 600 }
                    }
                });
            } else {
                this.weekly.data = data;
                this.weekly.update();
            }

            return true;
        } catch (error) {
            console.error("Error updating weekly chart:", error);
            return false;
        }
    }

    // Completed hours per day as a line. days: [{ label, hours }]
    updateTrend(days) {
        const canvas = this.getCanvas("trendChart");
        if (!canvas) return false;

        const list = Array.isArray(days) ? days : [];
        const data = {
            labels: list.map((day) => day.label),
            datasets: [{
                data: list.map((day) => Number(day.hours) || 0),
                borderColor: "#ea580c",
                backgroundColor: "rgba(249, 115, 22, 0.16)",
                fill: true,
                tension: 0.4,
                borderWidth: 2.5,
                pointRadius: 2.5,
                pointHoverRadius: 5,
                pointBackgroundColor: "#ea580c",
                pointBorderColor: "#0c0d0f",
                pointBorderWidth: 1.5
            }]
        };

        try {
            if (!this.trend) {
                this.trend = new Chart(canvas.getContext("2d"), {
                    type: "line",
                    data,
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        interaction: { mode: "index", intersect: false },
                        plugins: {
                            legend: { display: false },
                            tooltip: {
                                ...tooltipOptions(),
                                callbacks: {
                                    label: (context) => `${context.raw} hours completed`
                                }
                            }
                        },
                        scales: axisOptions(),
                        animation: { duration: 600 }
                    }
                });
            } else {
                this.trend.data = data;
                this.trend.update();
            }

            return true;
        } catch (error) {
            console.error("Error updating trend chart:", error);
            return false;
        }
    }
}

const subjectChart = new DashboardCharts();

export default subjectChart;
