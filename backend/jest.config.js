module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.test.ts'],
  testTimeout: 30000,
  modulePathIgnorePatterns: ['<rootDir>/dist/'],
  transform: {
    '^.+\\.tsx?$': ['ts-jest', {
      tsconfig: {
        strict: true,
        moduleResolution: 'node',
        noImplicitAny: false,
        allowSyntheticDefaultImports: true,
        esModuleInterop: true,
      },
      diagnostics: {
        warnOnly: true,
      },
    }],
  },
  moduleNameMapper: {
    // The session type augmentation is a .d.ts with no runtime code; map to empty module
    '\\.\\./types/session': '<rootDir>/src/__tests__/__mocks__/emptyModule.ts',
    '\\./types/session': '<rootDir>/src/__tests__/__mocks__/emptyModule.ts',
  },
};
