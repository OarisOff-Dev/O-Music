require('dotenv').config();
const { Client, GatewayIntentBits, REST, Routes, Collection, ActivityType } = require('discord.js');
const { LavalinkManager } = require('lavalink-client');
const fs = require('fs');
const path = require('path');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.GuildMessages
    ]
});

client.commands = new Collection();

// Configuration Lavalink avec meilleurs timeouts
client.lavalink = new LavalinkManager({
    nodes: [
        {
            id: "Ajie_Combined",
            host: "lava-all.ajieblogs.eu.org",
            port: 443,
            authorization: "https://dsc.gg/ajidevserver",
            secure: true,
            requestTimeout: 30000,
            retryDelay: 5000
        }
    ],
    sendToShard: (guildId, payload) => {
        const guild = client.guilds.cache.get(guildId);
        if (guild) guild.shard.send(payload);
    },
    client: {
        id: process.env.CLIENT_ID || "auto",
        username: "O-Music"
    },
    autoSkip: true,
    autoSkipOnResolveError: true,
    playerOptions: {
        maxErrorsPerTime: {
            threshold: 30_000,
            maxAmount: 10
        },
        minAutoPlayMs: 10_000,
        applyVolumeAsFilter: false,
        clientBasedPositionUpdateInterval: 100,
        defaultSearchPlatform: "ytsearch",
        volumeDecrementer: 1,
        requesterTransformer: null,
        onDisconnect: {
            autoReconnect: true,
            destroyPlayer: false
        },
        onEmptyQueue: {
            destroyAfterMs: 30_000,
            autoPlayFunction: null
        },
        useUnresolvedData: true
    },
    advancedOptions: {
        maxRetryDelay: 10000,
        debugOptions: {
            logCustomSearches: false,
            noAudio: false
        }
    },
    reconnectTries: 10,
    reconnectTimeout: 10000
});

// Événements Lavalink
client.lavalink
    .on("nodeConnect", (node) => {
        console.log(`✅ Connecté au nœud Lavalink: ${node.id}`);
    })
    .on("nodeDisconnect", (node, reason) => {
        console.log(`❌ Déconnecté du nœud ${node.id}:`, reason);
    })
    .on("nodeReconnect", (node) => {
        console.log(`🔄 Reconnexion au nœud: ${node.id}`);
    })
    .on("nodeError", (node, error) => {
        console.error(`❌ Erreur du nœud ${node.id}:`, error.message);
    })
    .on("trackStart", async (player, track) => {
        const channel = client.channels.cache.get(player.textChannelId);
        if (channel) {
            const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
            
            const embed = new EmbedBuilder()
                .setColor(0x1900FF)
                .setAuthor({ name: '🎵 Lecture en cours', iconURL: client.user.displayAvatarURL() })
                .setTitle(track.info.title)
                .setURL(track.info.uri || null)
                .setDescription(`>>> **Artiste:** ${track.info.author}\n**Durée:** \`${formatDuration(track.info.duration)}\`\n**Demandé par:** ${track.requester?.username || 'Inconnu'}`)
                .setThumbnail(track.info.artworkUrl || 'https://i.imgur.com/AfFp7pu.png')
                .addFields(
                    { name: '🔊 Volume', value: `${player.volume}%`, inline: true },
                    { name: '📋 Dans la file', value: `${player.queue.tracks.length} piste(s)`, inline: true },
                    { name: '🔁 Répétition', value: player.repeatMode === 'off' ? 'Désactivée' : 'Activée', inline: true }
                )
                .setFooter({ text: `O-Music • Musique de qualité`, iconURL: client.user.displayAvatarURL() })
                .setTimestamp();

            const row = new ActionRowBuilder()
                .addComponents(
                    new ButtonBuilder()
                        .setCustomId('music_pause')
                        .setEmoji('⏸️')
                        .setLabel('Pause')
                        .setStyle(ButtonStyle.Primary),
                    new ButtonBuilder()
                        .setCustomId('music_skip')
                        .setEmoji('⏭️')
                        .setLabel('Passer')
                        .setStyle(ButtonStyle.Primary),
                    new ButtonBuilder()
                        .setCustomId('music_stop')
                        .setEmoji('⏹️')
                        .setLabel('Arrêter')
                        .setStyle(ButtonStyle.Danger),
                    new ButtonBuilder()
                        .setCustomId('music_queue')
                        .setEmoji('📋')
                        .setLabel('File')
                        .setStyle(ButtonStyle.Secondary),
                    new ButtonBuilder()
                        .setCustomId('music_loop')
                        .setEmoji('🔁')
                        .setLabel('Répéter')
                        .setStyle(ButtonStyle.Secondary)
                );

            try {
                if (player.nowPlayingMessage) {
                    await player.nowPlayingMessage.edit({ embeds: [embed], components: [row] });
                } else {
                    const message = await channel.send({ embeds: [embed], components: [row] });
                    player.nowPlayingMessage = message;
                }
            } catch (error) {
                try {
                    const message = await channel.send({ embeds: [embed], components: [row] });
                    player.nowPlayingMessage = message;
                } catch (err) {
                    console.error('Erreur envoi message:', err.message);
                }
            }
        }
    })
    .on("trackError", (player, track, error) => {
        const channel = client.channels.cache.get(player.textChannelId);
        if (channel) {
            const { EmbedBuilder } = require('discord.js');
            const embed = new EmbedBuilder()
                .setColor('#E74C3C')
                .setTitle('❌ Erreur de lecture')
                .setDescription(`Impossible de lire **${track.info.title}**\n\nRaison: \`${error.message}\``)
                .setFooter({ text: 'La piste suivante sera jouée automatiquement' })
                .setTimestamp();
            channel.send({ embeds: [embed] }).catch(console.error);
        }
    })
    .on("queueEnd", async (player) => {
        try {
            if (player.nowPlayingMessage) {
                await player.nowPlayingMessage.delete();
            }
        } catch (error) {
            console.error('Erreur suppression message:', error.message);
        }
        player.destroy().catch(console.error);
    })
    .on("playerDestroy", (player) => {
        console.log(`🗑️ Player détruit pour: ${player.guildId}`);
        if (player.nowPlayingMessage) {
            player.nowPlayingMessage = null;
        }
    });

// Chargement des commandes
const commandsPath = path.join(__dirname, 'commands');
if (!fs.existsSync(commandsPath)) {
    fs.mkdirSync(commandsPath);
}

const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));

for (const file of commandFiles) {
    const filePath = path.join(commandsPath, file);
    try {
        const command = require(filePath);
        if ('data' in command && 'execute' in command) {
            client.commands.set(command.data.name, command);
            console.log(`✅ Commande chargée: ${command.data.name}`);
        }
    } catch (error) {
        console.error(`❌ Erreur chargement commande ${file}:`, error.message);
    }
}

// Événement Ready
client.once("clientReady", async () => {
    console.log(`🤖 Bot connecté: ${client.user.tag}`);
    client.user.setActivity('🎵 /play', { type: ActivityType.Listening });
    
    setTimeout(async () => {
        try {
            await client.lavalink.init({
                id: client.user.id,
                username: client.user.username
            });
            console.log('🎵 Lavalink initialisé avec succès');
        } catch (error) {
            console.error('❌ Erreur Lavalink:', error.message);
            console.log('⚠️ Le bot continuera sans Lavalink. Vérifie que ton serveur est accessible.');
        }
    }, 3000);

    const commands = [];
    for (const command of client.commands.values()) {
        commands.push(command.data.toJSON());
    }

    const rest = new REST({ version: '10' }).setToken(process.env.TOKEN);
    try {
        console.log('🔄 Enregistrement des commandes...');
        await rest.put(
            Routes.applicationCommands(client.user.id),
            { body: commands }
        );
        console.log('✅ Commandes enregistrées!');
    } catch (error) {
        console.error('❌ Erreur enregistrement:', error);
    }
});

client.on("raw", (data) => {
    try {
        client.lavalink.sendRawData(data);
    } catch (error) {
        // Ignorer les erreurs raw data
    }
});

client.on("interactionCreate", async interaction => {
    if (interaction.isChatInputCommand()) {
        const command = client.commands.get(interaction.commandName);
        if (!command) return;

        try {
            await command.execute(interaction, client);
        } catch (error) {
            console.error('Erreur commande:', error.message);
            const { EmbedBuilder } = require('discord.js');
            const errorEmbed = new EmbedBuilder()
                .setColor('#E74C3C')
                .setDescription('❌ **Une erreur est survenue lors de l\'exécution de cette commande.**\n\nVérifie que le serveur Lavalink est bien accessible.')
                .setTimestamp();
            
            try {
                if (interaction.replied || interaction.deferred) {
                    await interaction.followUp({ embeds: [errorEmbed], flags: 64 });
                } else {
                    await interaction.reply({ embeds: [errorEmbed], flags: 64 });
                }
            } catch (e) {
                console.error('Impossible de répondre:', e.message);
            }
        }
    }
    
    if (interaction.isButton()) {
        const player = client.lavalink.getPlayer(interaction.guild.id);
        
        if (!player) {
            return interaction.reply({ content: '❌ Aucune musique en cours!', flags: 64 });
        }

        const { EmbedBuilder } = require('discord.js');

        try {
            switch (interaction.customId) {
                case 'music_pause':
                    if (player.paused) {
                        await player.resume();
                        const resumeEmbed = new EmbedBuilder()
                            .setColor(0x1900FF)
                            .setDescription('▶️ **Lecture reprise**')
                            .setTimestamp();
                        await interaction.reply({ embeds: [resumeEmbed], flags: 64 });
                    } else {
                        await player.pause();
                        const pauseEmbed = new EmbedBuilder()
                            .setColor(0x1900FF)
                            .setDescription('⏸️ **Musique en pause**')
                            .setTimestamp();
                        await interaction.reply({ embeds: [pauseEmbed], flags: 64 });
                    }
                    break;

                case 'music_skip':
                    const skipped = player.queue.current;
                    await player.skip();
                    const skipEmbed = new EmbedBuilder()
                        .setColor(0x1900FF)
                        .setTitle('⏭️ Piste passée')
                        .setDescription(`**${skipped.info.title}**\npar ${skipped.info.author}`)
                        .setThumbnail(skipped.info.artworkUrl || 'https://i.imgur.com/AfFp7pu.png')
                        .setTimestamp();
                    await interaction.reply({ embeds: [skipEmbed], flags: 64 });
                    break;

                case 'music_stop':
                    try {
                        if (player.nowPlayingMessage) {
                            await player.nowPlayingMessage.delete();
                        }
                    } catch (error) {
                        console.error('Erreur suppression message:', error.message);
                    }
                    
                    await player.destroy();
                    
                    const stopEmbed = new EmbedBuilder()
                        .setColor('#E74C3C')
                        .setDescription('⏹️ **Lecture arrêtée**')
                        .setTimestamp();
                    await interaction.reply({ embeds: [stopEmbed], flags: 64 });
                    break;

                case 'music_queue':
                    const current = player.queue.current;
                    const queue = player.queue.tracks;
                    
                    let queueString = '';
                    if (queue.length > 0) {
                        queueString = queue.slice(0, 10).map((track, i) => {
                            return `\`${i + 1}.\` **${track.info.title}** - \`${formatDuration(track.info.duration)}\``;
                        }).join('\n');
                        
                        if (queue.length > 10) {
                            queueString += `\n\n*Et ${queue.length - 10} autre(s)...*`;
                        }
                    } else {
                        queueString = '*Aucune piste dans la file d\'attente*';
                    }
                    
                    const queueEmbed = new EmbedBuilder()
                        .setColor(0x1900FF)
                        .setTitle('📋 File d\'attente')
                        .setDescription(`**🎵 En cours:**\n${current.info.title} - \`${formatDuration(current.info.duration)}\`\n\n**📊 Pistes suivantes:**\n${queueString}`)
                        .setFooter({ text: `${queue.length} piste(s) • Volume: ${player.volume}%` })
                        .setTimestamp();
                    
                    await interaction.reply({ embeds: [queueEmbed], flags: 64 });
                    break;

                case 'music_loop':
                    if (player.repeatMode === 'off') {
                        player.setRepeatMode('track');
                        const loopOnEmbed = new EmbedBuilder()
                            .setColor(0x1900FF)
                            .setDescription('🔁 **Répétition de la piste activée**')
                            .setTimestamp();
                        await interaction.reply({ embeds: [loopOnEmbed], flags: 64 });
                    } else {
                        player.setRepeatMode('off');
                        const loopOffEmbed = new EmbedBuilder()
                            .setColor('#E74C3C')
                            .setDescription('🔁 **Répétition désactivée**')
                            .setTimestamp();
                        await interaction.reply({ embeds: [loopOffEmbed], flags: 64 });
                    }
                    break;
            }
        } catch (error) {
            console.error('Erreur bouton:', error.message);
            const errorEmbed = new EmbedBuilder()
                .setColor('#E74C3C')
                .setDescription('❌ **Une erreur est survenue**')
                .setTimestamp();
            await interaction.reply({ embeds: [errorEmbed], flags: 64 }).catch(() => {});
        }
    }
});

process.on('unhandledRejection', (error) => {
    console.error('Unhandled rejection:', error.message);
});

process.on('uncaughtException', (error) => {
    console.error('Uncaught exception:', error.message);
});

global.formatDuration = function(ms) {
    const seconds = Math.floor((ms / 1000) % 60);
    const minutes = Math.floor((ms / (1000 * 60)) % 60);
    const hours = Math.floor(ms / (1000 * 60 * 60));
    
    if (hours > 0) {
        return `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    }
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
};

function formatDuration(ms) {
    return global.formatDuration(ms);
}

client.login(process.env.TOKEN);
