// Type stub for ioredis-mock (no official @types package available)
declare module 'ioredis-mock' {
  import Redis from 'ioredis';
  class RedisMock extends Redis {
    constructor(options?: unknown);
  }
  export = RedisMock;
}
