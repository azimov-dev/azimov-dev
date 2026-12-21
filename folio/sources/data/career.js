/**
 * Career timeline. The track is 17 units long and years don't all take the same length:
 * the busy ones get more room. `from` and `to` are [ year, month ], and `to: null` means
 * still going. `lane` is the track, 0 on the left to 2 on the right.
 */
export const years = [
    { year: 2022, offset: 0 },
    { year: 2023, offset: 2.4 },
    { year: 2024, offset: 5.4 },
    { year: 2025, offset: 6.9 },
    { year: 2026, offset: 8.4 },
    { year: 2027, offset: 17 },
]

export const lines = [
    { texture: 'careerNajot', color: 'blue', lane: 1, from: [ 2022, 12 ], to: [ 2023, 9 ] },
    { texture: 'careerStudent', color: 'purple', lane: 0, from: [ 2023, 9 ], to: null },
    { texture: 'careerManager', color: 'orange', lane: 1, from: [ 2026, 5 ], to: [ 2026, 9 ] },
    { texture: 'careerIntern', color: 'green', lane: 2, from: [ 2026, 6 ], to: [ 2026, 8 ] },
    { texture: 'careerEngineer', color: 'orange', lane: 1, from: [ 2026, 9 ], to: null },
]

export const getOffset = ([ year, month ]) =>
{
    const index = years.findIndex(item => item.year === year)
    const start = years[index].offset
    const end = years[index + 1].offset
    return start + (end - start) * (month - 1) / 12
}

export const getYear = (offset) =>
{
    let current = years[0].year
    // The last entry only closes the last year
    for(const item of years.slice(0, -1))
    {
        if(offset >= item.offset)
            current = item.year
    }
    return current
}
