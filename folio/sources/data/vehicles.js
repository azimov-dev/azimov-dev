/**
 * How each car drives. Pairs are [ front, rear ].
 */
export default {
    // Rear engine, rear wheel drive: low, stiff, quick, and its tail steps out if you push it
    porsche: {
        file: 'vehicle/porsche.glb',
        // Wheels, from scripts/porsche.js
        wheelX: 1.036,
        wheelZ: 0.655,
        wheelRadius: 0.288,
        suspensionsHeights: { low: 0.845, mid: 1.15, high: 1.6 },
        suspensionsStiffness: { low: 32, mid: 34, high: 42 },
        suspensionCompression: 10,
        suspensionRelaxation: 4,
        // Power
        engineForceAmplitude: 330,
        engineShare: [ 0.5, 1.5 ],
        topSpeed: 6.5,
        topSpeedBoost: 45,
        brakeAmplitude: 40,
        brakeShare: [ 0.5, 1.5 ], // The brake is a handbrake: it slides the tail
        // Grip
        frictionSlip: [ 1.25, 1.3 ],
        sideFrictionStiffness: [ 3, 2.6 ],
        steeringAmplitude: 0.55,
        steeringAmplitudeFast: 0.2, // At full boost, or it would spin at the slightest touch
        // Engine sound
        engineRate: 1.2,
        boostTrails: { x: - 1.95, y: - 0.45, z: 0.5 },
    },

    // Bruno's truck, brought back by the Konami code
    truck: {
        file: 'vehicle/default-compressed.glb',
        wheelX: 0.9,
        wheelZ: 0.75,
        wheelRadius: 0.4,
        suspensionsHeights: { low: 0.88, mid: 1.23, high: 1.63 },
        suspensionsStiffness: { low: 20, mid: 30, high: 40 },
        suspensionCompression: 10,
        suspensionRelaxation: 2.7,
        engineForceAmplitude: 300,
        engineShare: [ 1, 1 ],
        topSpeed: 5,
        topSpeedBoost: 40,
        brakeAmplitude: 35,
        brakeShare: [ 1, 1 ],
        frictionSlip: [ 0.9, 0.9 ],
        sideFrictionStiffness: [ 3, 3 ],
        steeringAmplitude: 0.5,
        steeringAmplitudeFast: 0.5,
        engineRate: 1,
        boostTrails: { x: - 1.28, y: 0.1, z: 0.55 },
    },
}
