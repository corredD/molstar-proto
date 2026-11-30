import type { StorybookConfig } from '@storybook/react-vite';
import react from '@vitejs/plugin-react';
import * as path from 'path';

const config: StorybookConfig = {
    stories: ['../src/apps/virus-on-the-rock/**/*.stories.@(ts|tsx)'],
    framework: {
        name: '@storybook/react-vite',
        options: {},
    },
    core: {
        disableTelemetry: true,
    },
    viteFinal: async (viteConfig) => {
        const rootDir = process.cwd();
        viteConfig.plugins = [...(viteConfig.plugins ?? []), react()];
        viteConfig.resolve = {
            ...viteConfig.resolve,
            alias: {
                ...viteConfig.resolve?.alias,
                'mol-plugin-ui': path.resolve(rootDir, 'src/mol-plugin-ui'),
                'mol-plugin-state': path.resolve(rootDir, 'src/mol-plugin-state'),
                'mol-util': path.resolve(rootDir, 'src/mol-util'),
            },
        };
        return viteConfig;
    },
};

export default config;
