import type { Preview } from '@storybook/react-vite';
import '../src/apps/virus-on-the-rock/style.scss';
import '../src/apps/virus-on-the-rock/ui/storybook/alternative-ui.scss';

const preview: Preview = {
    parameters: {
        layout: 'fullscreen',
        backgrounds: {
            default: 'votr-dark',
            values: [
                { name: 'votr-dark', value: '#09111a' },
                { name: 'stage-black', value: '#04070c' },
            ],
        },
        controls: {
            matchers: {
                color: /(background|color)$/i,
                date: /Date$/i,
            },
        },
    },
};

export default preview;
