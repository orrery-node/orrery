/** The milliseconds of its own work this process has done, for a test of how long reading a file takes: the clock on the wall
 * also counts the wait for a turn while every other test runs. */
export const worked = (): number => process.cpuUsage().user / 1000;
