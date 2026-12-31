/**
 * Lets the window paint and take input in the middle of a long run of work: what is waiting goes
 * first, and the run picks up right after, without the pause a timer adds.
 */
export const breathe = (): Promise<void> =>
  new Promise((done) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      done();
    };
    channel.port2.postMessage(null);
  });
